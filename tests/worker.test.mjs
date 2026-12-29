import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const { default: worker } = await import(
  new URL("../worker.js", import.meta.url).href
);

const ORIGIN = "https://hirakotenge-dev.github.io";
const ACCESS_KEY = "test-access-key";

function makeEnv() {
  const aiCalls = [];
  return {
    aiCalls,
    AURORA_ACCESS_KEY: ACCESS_KEY,
    AI: {
      run: async (model, input) => {
        aiCalls.push({ model, input });
        return { response: "Resposta de teste da AURORA." };
      }
    },
    MEMORY: {
      prepare: () => ({
        all: async () => ({ results: [] })
      })
    }
  };
}

function makeRequest({ webSearch = false, origin = ORIGIN, authorized = true, content = "Consegue códigos de Attack on Titan Revolution?" } = {}) {
  return new Request("https://aurora-test.workers.dev/chat", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: authorized ? "Bearer " + ACCESS_KEY : "",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      webSearch,
      messages: [{ role: "user", content }]
    })
  });
}

test("continua a conversa quando Tavily retorna limite 429", async () => {
  const originalFetch = globalThis.fetch;
  const env = makeEnv();
  let tavilyCalls = 0;
  globalThis.fetch = async () => {
    tavilyCalls++;
    return new Response("rate limit", { status: 429 });
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: true }), env);
    const body = await response.json();
    const systemPrompt = env.aiCalls[0]?.input?.messages?.[0]?.content || "";

    assert.equal(response.status, 200);
    assert.equal(body.reply, "Resposta de teste da AURORA.");
    assert.deepEqual(body.sources, []);
    assert.equal(tavilyCalls, 1);
    assert.match(systemPrompt, /pesquisa.*temporariamente indisponível/i);
    assert.match(systemPrompt, /Não diga que pesquisou/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("não chama Tavily quando a pesquisa não foi solicitada", async () => {
  const originalFetch = globalThis.fetch;
  const env = makeEnv();
  let tavilyCalls = 0;
  globalThis.fetch = async () => {
    tavilyCalls++;
    throw new Error("Tavily não deveria ser chamada");
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Explique a diferença entre massa e peso." }), env);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.reply, "Resposta de teste da AURORA.");
    assert.deepEqual(body.sources, []);
    assert.equal(tavilyCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("inclui fontes e contexto quando Tavily funciona", async () => {
  const originalFetch = globalThis.fetch;
  const env = makeEnv();
  globalThis.fetch = async () => new Response(JSON.stringify({
    results: [{
      title: "Página oficial do jogo",
      url: "https://example.com/game-codes",
      content: "Informação de teste sobre códigos promocionais.",
      score: 0.99
    }]
  }), { status: 200, headers: { "Content-Type": "application/json" } });

  try {
    const response = await worker.fetch(makeRequest({ webSearch: true }), env);
    const body = await response.json();
    const systemPrompt = env.aiCalls[0]?.input?.messages?.[0]?.content || "";

    assert.equal(response.status, 200);
    assert.equal(body.sources.length, 1);
    assert.equal(body.sources[0].url, "https://example.com/game-codes");
    assert.match(systemPrompt, /Página oficial do jogo/);
    assert.match(systemPrompt, /https:\/\/example.com\/game-codes/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("bloqueia origens diferentes da origem autorizada", async () => {
  const response = await worker.fetch(makeRequest({
    origin: "https://attacker.example",
    webSearch: false
  }), makeEnv());

  assert.equal(response.status, 403);
});

test("rejeita requisições sem autenticação", async () => {
  const response = await worker.fetch(makeRequest({
    authorized: false,
    webSearch: false
  }), makeEnv());

  assert.equal(response.status, 401);
});

test("executa ferramenta de cálculo e devolve o resultado ao modelo", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  let callCount = 0;
  let receivedToolResult = null;
  const env = makeEnv();
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) {
      assert.equal(input.tool_choice, "auto");
      assert.equal(input.tools[0].function.name, "calculate");
      return {
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "calc-call-1",
              type: "function",
              function: {
                name: "calculate",
                arguments: JSON.stringify({ expression: "(12 + 3) * 2" })
              }
            }]
          }
        }]
      };
    }
    assert.equal(input.tool_choice, "auto");
    const toolMessage = input.messages.find(message => message.role === "tool");
    receivedToolResult = JSON.parse(toolMessage.content);
    return { response: "O resultado é 30." };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Crie uma tarefa para preparar relatório técnico." }), env);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(callCount, 2);
    assert.deepEqual(receivedToolResult, { expression: "(12 + 3) * 2", result: 30 });
    assert.equal(body.reply, "O resultado é 30.");
    assert.deepEqual(body.toolsUsed, [{ name: "calculate", success: true }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fornece decomposição matemática verificável para multiplicação de dois algarismos", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeEnv();
  let callCount = 0;
  let receivedToolResult = null;
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) {
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "calc-breakdown-1", type: "function",
        function: { name: "calculate", arguments: JSON.stringify({ expression: "17 * 23" }) }
      }] } }] };
    }
    const toolMessage = input.messages.find(message => message.role === "tool");
    receivedToolResult = JSON.parse(toolMessage.content);
    assert.match(input.messages[0].content, /use exatamente os valores e etapas desse campo/);
    return { response: "17 × 23 = 391. 510 + 340 = 851." };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Liste todas as minhas tarefas." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(callCount, 2);
    assert.deepEqual(receivedToolResult, {
      expression: "17 * 23",
      result: 391,
      breakdown: {
        method: "decomposição em dezenas e unidades",
        steps: [
          { expression: "17 × 20", result: 340 },
          { expression: "17 × 3", result: 51 },
          { expression: "340 + 51", result: 391 }
        ],
        verifiedResult: 391
      }
    });
    assert.equal(body.reply, "17 × 23 = 391.\n\nDecomposição em dezenas e unidades:\n17 × 20 = 340\n17 × 3 = 51\n340 + 51 = 391\nResultado verificado: 391.");
    assert.deepEqual(body.toolsUsed, [{ name: "calculate", success: true }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("preserva a precisão de multiplicações inteiras grandes", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeEnv();
  let callCount = 0;
  let toolResult = null;
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) {
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "calc-large-integer", type: "function",
        function: { name: "calculate", arguments: JSON.stringify({ expression: "1234567890123 * 10" }) }
      }] } }] };
    }
    toolResult = JSON.parse(input.messages.find(message => message.role === "tool").content);
    return { response: "resultado recebido" };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Conclua a tarefa Estudar Workers AI." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(toolResult.result, 12345678901230);
    assert.equal(toolResult.breakdown.verifiedResult, 12345678901230);
    assert.equal(body.reply, "1234567890123 × 10 = 12345678901230.\n\nDecomposição em dezenas e unidades:\n1234567890123 × 10 = 12345678901230\n1234567890123 × 0 = 0\n12345678901230 + 0 = 12345678901230\nResultado verificado: 12345678901230.");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("bloqueia código arbitrário dentro dos argumentos da ferramenta", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  let toolOutput = null;
  let callCount = 0;
  const env = makeEnv();
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) {
      return {
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "calc-call-unsafe",
              type: "function",
              function: {
                name: "calculate",
                arguments: JSON.stringify({ expression: "1 + process.exit()" })
              }
            }]
          }
        }]
      };
    }
    const toolMessage = input.messages.find(message => message.role === "tool");
    toolOutput = JSON.parse(toolMessage.content);
    return { response: "Não foi possível calcular essa expressão." };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Liste as tarefas pendentes." }), env);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.ok(toolOutput.error);
    assert.deepEqual(body.toolsUsed, [{ name: "calculate", success: false }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function makeTaskEnv() {
  const env = makeEnv();
  const tasks = [];
  env.tasks = tasks;
  env.MEMORY.prepare = (sql) => ({
    all: async () => ({ results: sql.includes("FROM tasks") ? tasks.slice() : [] }),
    bind: (...params) => ({
      all: async () => {
        if (sql.includes("lower(title)=lower(?)")) {
          return { results: tasks.filter(task => task.title.toLowerCase() === String(params[0]).toLowerCase()).slice(0, 2) };
        }
        if (sql.includes("WHERE status=?")) {
          return { results: tasks.filter(task => task.status === params[0]) };
        }
        return { results: tasks.slice() };
      },
      first: async () => {
        if (sql.includes("WHERE id=?")) return tasks.find(task => task.id === params[0]) || null;
        return null;
      },
      run: async () => {
        if (sql.startsWith("INSERT INTO tasks")) {
          const [id, title, description, priority, due_date, created_at, updated_at] = params;
          tasks.push({ id, title, description, status: "pending", priority, due_date, created_at, updated_at });
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("UPDATE tasks")) {
          const [title, description, status, priority, due_date, updated_at, id] = params;
          const task = tasks.find(item => item.id === id);
          if (!task) return { meta: { changes: 0 } };
          Object.assign(task, { title, description, status, priority, due_date, updated_at });
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("DELETE FROM tasks")) {
          const index = tasks.findIndex(item => item.id === params[0]);
          if (index < 0) return { meta: { changes: 0 } };
          tasks.splice(index, 1);
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }
    })
  });
  return env;
}

function makeApiRequest(path, { method = "GET", body = undefined } = {}) {
  return new Request("https://aurora-test.workers.dev" + path, {
    method,
    headers: {
      Origin: ORIGIN,
      Authorization: "Bearer " + ACCESS_KEY,
      "Content-Type": "application/json"
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test("cria uma tarefa persistente pela ferramenta do agente", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeTaskEnv();
  let callCount = 0;
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) {
      const toolNames = input.tools.map(tool => tool.function.name);
      assert.ok(toolNames.includes("create_task"));
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "task-create-1",
        type: "function",
        function: { name: "create_task", arguments: JSON.stringify({
          title: "Revisar arquitetura da AURORA",
          description: "Validar a camada de ferramentas.",
          priority: "high"
        }) }
      }] } }] };
    }
    const toolMessage = input.messages.find(message => message.role === "tool");
    const result = JSON.parse(toolMessage.content);
    assert.equal(result.task.title, "Revisar arquitetura da AURORA");
    return { response: "Tarefa registrada." };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Crie uma tarefa para revisar a arquitetura da AURORA." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(env.tasks.length, 1);
    assert.equal(env.tasks[0].priority, "high");
    assert.equal(body.reply, "Tarefa registrada.");
    assert.deepEqual(body.toolsUsed, [{ name: "create_task", success: true }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("executa ferramentas em turnos sucessivos e usa o resultado anterior", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeTaskEnv();
  let callCount = 0;
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) {
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "multi-create-1", type: "function",
        function: { name: "create_task", arguments: JSON.stringify({ title: "Preparar relatório técnico" }) }
      }] } }] };
    }
    if (callCount === 2) {
      assert.equal(input.tool_choice, "auto");
      const previousTool = input.messages.find(message => message.role === "tool");
      assert.equal(JSON.parse(previousTool.content).task.title, "Preparar relatório técnico");
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "multi-list-1", type: "function",
        function: { name: "list_tasks", arguments: JSON.stringify({ status: "pending" }) }
      }] } }] };
    }
    if (callCount === 3) {
      const toolMessages = input.messages.filter(message => message.role === "tool");
      assert.equal(toolMessages.length, 2);
      assert.equal(JSON.parse(toolMessages[1].content).tasks[0].title, "Preparar relatório técnico");
      return { response: "A tarefa foi criada e confirmada na lista." };
    }
    throw new Error("Número inesperado de chamadas ao modelo.");
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Crie uma tarefa para preparar relatório técnico." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(callCount, 3);
    assert.equal(body.reply, "A tarefa foi criada e confirmada na lista.");
    assert.deepEqual(body.toolsUsed, [
      { name: "create_task", success: true },
      { name: "list_tasks", success: true }
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("limita a execução a quatro chamadas de ferramenta por mensagem", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeTaskEnv();
  let modelCalls = 0;
  env.AI.run = async (model, input) => {
    modelCalls++;
    if (input.tool_choice === "none") {
      assert.equal(input.messages.filter(message => message.role === "tool").length, 4);
      return { response: "Interrompi a execução ao atingir o limite de segurança." };
    }
    const callNumber = modelCalls;
    return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
      id: "bounded-call-" + callNumber, type: "function",
      function: { name: "list_tasks", arguments: JSON.stringify({ status: "all" }) }
    }] } }] };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Liste todas as minhas tarefas." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.toolsUsed.length, 4);
    assert.equal(modelCalls, 5);
    assert.ok(body.toolsUsed.every(item => item.name === "list_tasks" && item.success));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("ferramenta de escrita: nega mutações quando o usuário expressa proibição", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const cases = [
    { name: "create_task", content: "Não crie uma tarefa para isso.", args: { title: "Não autorizada" } },
    { name: "complete_task", content: "Não conclua a tarefa Estudar Workers AI.", args: { title: "Estudar Workers AI" } }
  ];
  for (const item of cases) {
    const env = makeTaskEnv();
    if (item.name === "complete_task") env.tasks.push({
      id: "task-negative", title: "Estudar Workers AI", description: "",
      status: "pending", priority: "normal", due_date: null,
      created_at: "2026-12-28T00:00:00.000Z", updated_at: "2026-12-28T00:00:00.000Z"
    });
    let calls = 0;
    env.AI.run = async () => {
      calls++;
      if (calls === 1) return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "negative-mutation", type: "function",
        function: { name: item.name, arguments: JSON.stringify(item.args) }
      }] } }] };
      return { response: "Ação não executada." };
    };
    const response = await worker.fetch(makeRequest({
      webSearch: false,
      content: item.content
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.toolsUsed[0].success, false);
    assert.match(body.reply, /Não concluí a alteração solicitada/);
    if (item.name === "create_task") assert.equal(env.tasks.length, 0);
    else assert.equal(env.tasks[0].status, "pending");
  }
  globalThis.fetch = originalFetch;
});

test("ferramenta de escrita: chamadas idênticas de criação são deduplicadas no mesmo turno", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeTaskEnv();
  env.AI.run = async (_model, input) => {
    if (input.messages.filter(message => message.role === "tool").length === 0) {
      const args = JSON.stringify({ title: "Tarefa idempotente" });
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [
        { id: "duplicate-create-1", type: "function", function: { name: "create_task", arguments: args } },
        { id: "duplicate-create-2", type: "function", function: { name: "create_task", arguments: args } }
      ] } }] };
    }
    const toolMessages = input.messages.filter(message => message.role === "tool");
    assert.equal(JSON.parse(toolMessages[1].content).deduplicatedInTurn, true);
    return { response: "A tarefa foi registrada uma única vez." };
  };
  try {
    const response = await worker.fetch(makeRequest({
      webSearch: false,
      content: "Coloque uma tarefa para testar a idempotência."
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(env.tasks.length, 1);
    assert.equal(body.reply, "A tarefa foi registrada uma única vez.");
    assert.deepEqual(body.toolsUsed, [
      { name: "create_task", success: true },
      { name: "create_task", success: true }
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("conclui uma tarefa pelo título exato", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeTaskEnv();
  env.tasks.push({
    id: "task-1", title: "Estudar Workers AI", description: "",
    status: "pending", priority: "normal", due_date: null,
    created_at: "2026-12-28T00:00:00.000Z", updated_at: "2026-12-28T00:00:00.000Z"
  });
  let callCount = 0;
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) {
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "task-complete-1", type: "function",
        function: { name: "complete_task", arguments: JSON.stringify({ title: "Estudar Workers AI" }) }
      }] } }] };
    }
    const toolMessage = input.messages.find(message => message.role === "tool");
    assert.equal(JSON.parse(toolMessage.content).task.status, "completed");
    return { response: "Tarefa concluída." };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Conclua a tarefa Estudar Workers AI." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(env.tasks[0].status, "completed");
    assert.deepEqual(body.toolsUsed, [{ name: "complete_task", success: true }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("expõe tarefas persistentes por API autenticada", async () => {
  const env = makeTaskEnv();
  const created = await worker.fetch(makeApiRequest("/tasks", {
    method: "POST",
    body: { title: "Testar API de tarefas", priority: "normal" }
  }), env);
  const createdBody = await created.json();
  assert.equal(created.status, 201);
  assert.equal(createdBody.task.title, "Testar API de tarefas");

  const listed = await worker.fetch(makeApiRequest("/tasks"), env);
  const listedBody = await listed.json();
  assert.equal(listed.status, 200);
  assert.equal(listedBody.tasks.length, 1);
});

test("lista tarefas pela ferramenta do agente", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeTaskEnv();
  env.tasks.push({
    id: "task-list-1", title: "Auditar memória", description: "",
    status: "pending", priority: "high", due_date: null,
    created_at: "2026-12-28T00:00:00.000Z", updated_at: "2026-12-28T00:00:00.000Z"
  });
  let callCount = 0;
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
      id: "task-list-call", type: "function",
      function: { name: "list_tasks", arguments: JSON.stringify({ status: "pending" }) }
    }] } }] };
    const toolMessage = input.messages.find(message => message.role === "tool");
    assert.equal(JSON.parse(toolMessage.content).tasks[0].title, "Auditar memória");
    return { response: "Há uma tarefa pendente." };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Liste as tarefas pendentes." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(body.toolsUsed, [{ name: "list_tasks", success: true }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("não conclui tarefas quando o título é ambíguo", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Pesquisa não solicitada"); };
  const env = makeTaskEnv();
  for (const id of ["task-duplicate-1", "task-duplicate-2"]) {
    env.tasks.push({
      id, title: "Preparar relatório", description: "",
      status: "pending", priority: "normal", due_date: null,
      created_at: "2026-12-28T00:00:00.000Z", updated_at: "2026-12-28T00:00:00.000Z"
    });
  }
  let callCount = 0;
  env.AI.run = async (model, input) => {
    callCount++;
    if (callCount === 1) return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{
      id: "task-ambiguous-call", type: "function",
      function: { name: "complete_task", arguments: JSON.stringify({ title: "Preparar relatório" }) }
    }] } }] };
    const toolMessage = input.messages.find(message => message.role === "tool");
    assert.match(JSON.parse(toolMessage.content).error, /mesmo título/);
    return { response: "Encontrei tarefas com o mesmo título. Qual delas deseja concluir?" };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false, content: "Conclua a tarefa Preparar relatório." }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.ok(env.tasks.every(task => task.status === "pending"));
    assert.deepEqual(body.toolsUsed, [{ name: "complete_task", success: false }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("permite preflight CORS para atualização de tarefas", async () => {
  const response = await worker.fetch(new Request("https://aurora-test.workers.dev/tasks/task-1", {
    method: "OPTIONS",
    headers: {
      Origin: ORIGIN,
      "Access-Control-Request-Method": "PATCH"
    }
  }), makeTaskEnv());

  assert.equal(response.status, 204);
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /PATCH/);
});

test("permite atualizar e excluir tarefas pela API", async () => {
  const env = makeTaskEnv();
  const created = await worker.fetch(makeApiRequest("/tasks", {
    method: "POST",
    body: { title: "Revisar testes" }
  }), env);
  const createdBody = await created.json();
  const id = createdBody.task.id;

  const updated = await worker.fetch(makeApiRequest("/tasks/" + id, {
    method: "PATCH",
    body: { status: "completed" }
  }), env);
  const updatedBody = await updated.json();
  assert.equal(updated.status, 200);
  assert.equal(updatedBody.task.status, "completed");

  const deleted = await worker.fetch(makeApiRequest("/tasks/" + id, { method: "DELETE" }), env);
  const deletedBody = await deleted.json();
  assert.equal(deleted.status, 200);
  assert.equal(deletedBody.deleted, 1);
  assert.equal(env.tasks.length, 0);
});
