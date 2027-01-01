import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const { default: worker } = await import(new URL("../worker.js", import.meta.url).href);
const ORIGIN = "https://hirakotenge-dev.github.io";
const ACCESS_KEY = "test-access-key";

function makeMemoryEnv() {
  const memories = [];
  const env = {
    memories,
    AURORA_ACCESS_KEY: ACCESS_KEY,
    AI: { run: async () => ({ response: "Resposta de teste." }) },
    MEMORY: {
      prepare(sql) {
        return {
          first: async () => {
            if (sql.includes("SELECT 1 AS connected")) return { connected: 1 };
            return null;
          },
          all: async () => ({ results: memories.slice() }),
          bind(...params) {
            return {
              all: async () => ({ results: memories.filter(item => item.content === params[0]) }),
              first: async () => {
                if (sql.includes("SELECT 1 AS connected")) return { connected: 1 };
                if (sql.includes("WHERE content=?")) return memories.find(item => item.content === params[0]) || null;
                if (sql.includes("WHERE id=?")) return memories.find(item => item.id === params[0]) || null;
                return null;
              },
              run: async () => {
                if (sql.startsWith("INSERT INTO memories")) {
                  const [id, category, content, created_at, updated_at] = params;
                  memories.push({ id, category, content, created_at, updated_at });
                  return { meta: { changes: 1 } };
                }
                if (sql.startsWith("UPDATE memories")) {
                  const [category, content, updated_at, id] = params;
                  const item = memories.find(value => value.id === id);
                  if (!item) return { meta: { changes: 0 } };
                  Object.assign(item, { category, content, updated_at });
                  return { meta: { changes: 1 } };
                }
                if (sql.startsWith("DELETE FROM memories")) {
                  const index = memories.findIndex(item => item.id === params[0]);
                  if (index < 0) return { meta: { changes: 0 } };
                  memories.splice(index, 1);
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
            };
          }
        };
      }
    }
  };
  return env;
}

function request(path, { method = "GET", body } = {}) {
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

test("memória: cria, lista, atualiza e exclui registros persistentes", async () => {
  const env = makeMemoryEnv();
  const createdResponse = await worker.fetch(request("/memory", {
    method: "POST",
    body: { content: "Preferência de teste da AURORA", category: "preference" }
  }), env);
  const created = await createdResponse.json();
  assert.equal(createdResponse.status, 201);
  assert.equal(created.memory.category, "preference");

  const listResponse = await worker.fetch(request("/memory"), env);
  const list = await listResponse.json();
  assert.equal(listResponse.status, 200);
  assert.equal(list.memories.length, 1);
  assert.equal(list.memories[0].content, "Preferência de teste da AURORA");

  const updateResponse = await worker.fetch(request("/memory/" + created.memory.id, {
    method: "PUT",
    body: { content: "Preferência atualizada", category: "project" }
  }), env);
  const updated = await updateResponse.json();
  assert.equal(updateResponse.status, 200);
  assert.equal(updated.memory.content, "Preferência atualizada");
  assert.equal(updated.memory.category, "project");

  const deleteResponse = await worker.fetch(request("/memory/" + created.memory.id, {
    method: "DELETE"
  }), env);
  const deleted = await deleteResponse.json();
  assert.equal(deleteResponse.status, 200);
  assert.equal(deleted.deleted, 1);
  assert.equal(env.memories.length, 0);
});

test("memória: rejeita segredos e conteúdos inválidos", async () => {
  const env = makeMemoryEnv();
  for (const content of ["", "token: abcdefghijklmnopqrstuvwxyz123456", "Bearer abcdefghijklmnopqrstuvwxyz123456"]) {
    const response = await worker.fetch(request("/memory", {
      method: "POST",
      body: { content }
    }), env);
    assert.equal(response.status, 400);
  }
  assert.equal(env.memories.length, 0);
});

test("memória: impede duplicação ao atualizar um registro", async () => {
  const env = makeMemoryEnv();
  const first = await worker.fetch(request("/memory", {
    method: "POST", body: { content: "Primeira memória" }
  }), env);
  const firstBody = await first.json();
  await worker.fetch(request("/memory", {
    method: "POST", body: { content: "Outra memória" }
  }), env);

  const duplicate = await worker.fetch(request("/memory/" + firstBody.memory.id, {
    method: "PUT", body: { content: "Outra memória", category: "general" }
  }), env);
  const body = await duplicate.json();
  assert.equal(duplicate.status, 409);
  assert.equal(body.duplicate, true);
  assert.equal(env.memories[0].content, "Primeira memória");
});

test("memória: comando conversacional salva uma vez e reconhece duplicata", async () => {
  const env = makeMemoryEnv();
  const makeChat = () => new Request("https://aurora-test.workers.dev/chat", {
    method: "POST",
    headers: { Origin: ORIGIN, Authorization: "Bearer " + ACCESS_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "Guarde na memória: AURORA deve priorizar segurança." }] })
  });
  const first = await worker.fetch(makeChat(), env);
  const firstBody = await first.json();
  assert.equal(first.status, 201);
  assert.equal(firstBody.memorySaved, true);
  assert.equal(firstBody.alreadySaved, false);

  const second = await worker.fetch(makeChat(), env);
  const secondBody = await second.json();
  assert.equal(second.status, 200);
  assert.equal(secondBody.memorySaved, true);
  assert.equal(secondBody.alreadySaved, true);
  assert.equal(env.memories.length, 1);
});

test("interface: scripts JavaScript embutidos têm sintaxe válida", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const scripts = [];
  let cursor = 0;
  while (true) {
    const open = html.indexOf("<script", cursor);
    if (open < 0) break;
    const contentStart = html.indexOf(">", open) + 1;
    const close = html.indexOf("</script>", contentStart);
    if (contentStart > 0 && close >= 0) {
      scripts.push(html.slice(contentStart, close));
      cursor = close + 9;
    } else break;
  }
  assert.ok(scripts.length > 0, "A interface deve conter ao menos um script embutido.");
  for (const source of scripts) new vm.Script(source);
});

test("interface: mantém navegação, áreas, conexão, exportação e PWA", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const requiredIds = [
    "dashboardDrawer", "edgeHandle", "home", "memory", "projects", "tasks",
    "automations", "settings", "chatForm", "messageInput",
    "memoryForm", "projectForm", "taskForm", "apiEndpoint", "apiToken",
    "saveApiBtn", "testApiBtn", "exportBtn", "clearBtn"
  ];
  for (const id of requiredIds) assert.match(html, new RegExp('id="' + id + '"'));

  assert.doesNotMatch(html, /web-search|id="webAutoStatus"/);
  assert.match(html, /id="webAutoStatusNote"/);

  for (const area of ["home", "memory", "projects", "tasks", "automations", "settings"]) {
    assert.match(html, new RegExp('data-view="' + area + '"'));
  }
  assert.match(html, /localStorage\.setItem\('aurora_/);
  assert.match(html, /function renderMarkdown\(/);
  assert.match(html, /function syncTasks\(/);
  assert.match(html, /function syncMemories\(/);
  assert.match(html, /navigator\.serviceWorker\.register/);
  assert.match(html, /beforeinstallprompt/);
  assert.match(html, /URL\.createObjectURL/);
  assert.match(html, /escapeMarkdownHtml/);
  assert.ok(html.includes("function persistConversations("));
  assert.ok(html.includes("function createConversation("));
  assert.ok(html.includes("function resetCurrentConversation("));
  assert.ok(html.includes("async function sendMessage("));
  assert.ok(html.includes("function renderConversationHistory("));
  assert.ok(html.includes("function renderMemoryList("));
  assert.ok(html.includes("function addForm("));
  assert.ok(html.includes("async function syncTasks("));
  assert.ok(html.includes("async function syncMemories("));
  assert.ok(html.includes("function openDashboard("));
  assert.ok(html.includes("function closeDashboard("));
  assert.match(html, /SpeechRecognition/);
  assert.doesNotMatch(html, /Web automática/);
  assert.match(html, /function describeConnectionError\(/);
  assert.match(html, /não comprova falha da pesquisa web/);
  assert.match(html, /decide automaticamente quando consultar a internet/);
  assert.doesNotMatch(html, /webSearchEnabled/);
  assert.match(html, /healthData\.model/);
  assert.ok(html.includes("/chat"));
  assert.ok(html.includes("/tasks"));
  assert.ok(html.includes("/memory"));
  assert.match(html, /rel='noopener noreferrer'/);
  assert.match(html, /aurora-dados\.json/);
  assert.match(html, /Apagar conversas, memórias locais, projetos e tarefas/);
  assert.match(html, /Área reservada para integrações futuras/);
  assert.match(html, /serviceWorker\.register/);
});


test("memória: POST idempotente não cria registros duplicados", async () => {
  const env = makeMemoryEnv();
  const payload = { content: "AURORA deve evitar duplicação", category: "technical" };
  const first = await worker.fetch(request("/memory", { method: "POST", body: payload }), env);
  const second = await worker.fetch(request("/memory", { method: "POST", body: payload }), env);
  const firstBody = await first.json();
  const secondBody = await second.json();
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(firstBody.alreadySaved, false);
  assert.equal(secondBody.alreadySaved, true);
  assert.equal(secondBody.memory.id, firstBody.memory.id);
  assert.equal(env.memories.length, 1);
});

test("health: confirma conectividade real com D1", async () => {
  const env = makeMemoryEnv();
  const healthy = await worker.fetch(request("/health"), env);
  assert.equal(healthy.status, 200);
  assert.equal((await healthy.json()).memory, true);

  env.MEMORY.prepare = () => ({ first: async () => { throw new Error("D1 indisponível"); } });
  const unavailable = await worker.fetch(request("/health"), env);
  const body = await unavailable.json();
  assert.equal(unavailable.status, 503);
  assert.equal(body.memory, false);
});

test("ferramenta de escrita: intenção ambígua bloqueia execução e impede falsa confirmação", async () => {
  const env = makeMemoryEnv();
  let calls = 0;
  env.AI.run = async () => {
    calls++;
    if (calls === 1) return { choices: [{ message: {
      role: "assistant", content: null, tool_calls: [{
        id: "create-task-ambiguous", type: "function",
        function: { name: "create_task", arguments: JSON.stringify({ title: "Tarefa não autorizada" }) }
      }]
    } }] };
    return { response: "Tarefa criada com sucesso!" };
  };
  const response = await worker.fetch(request("/chat", {
    method: "POST",
    body: { messages: [{ role: "user", content: "Quais tarefas estão pendentes?" }] }
  }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.toolsUsed, [{ name: "create_task", success: false }]);
  assert.match(body.reply, /Não concluí a alteração solicitada/);
  assert.equal(env.memories.length, 0);
});


test("pesquisa web: respeita pedidos explícitos para não pesquisar", async () => {
  const env = makeMemoryEnv();
  const originalFetch = globalThis.fetch;
  let searchCalls = 0;
  globalThis.fetch = async () => {
    searchCalls++;
    throw new Error("A pesquisa foi acionada indevidamente");
  };
  env.AI.run = async () => ({ response: "Resposta com conhecimento disponível." });
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      body: { messages: [{ role: "user", content: "Não pesquise na internet; responda apenas com conhecimento geral." }] }
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(searchCalls, 0);
    assert.equal(body.webSearch.attempted, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("pesquisa web: detecta consultas locais e preços sem exigir botão manual", async () => {
  const cases = [
    { content: "Quais restaurantes existem em Manaus?", reason: "consulta_local" },
    { content: "Quanto custa atualmente uma assinatura de ferramenta X?", reason: "informacao_temporal" }
  ];
  for (const item of cases) {
    const env = makeMemoryEnv();
    const originalFetch = globalThis.fetch;
    let searchCalls = 0;
    globalThis.fetch = async () => {
      searchCalls++;
      return new Response(JSON.stringify({ results: [{
        title: "Fonte externa", url: "https://example.com/result", content: "Resultado de teste"
      }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    try {
      const response = await worker.fetch(request("/chat", {
        method: "POST",
        body: { messages: [{ role: "user", content: item.content }] }
      }), env);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(searchCalls, 1);
      assert.equal(body.webSearch.reason, item.reason);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});

test("pesquisa web: detecta automaticamente pedidos atuais e códigos de jogos", async () => {
  const env = makeMemoryEnv();
  const originalFetch = globalThis.fetch;
  let searchCalls = 0;
  let modelSystemPrompt = "";
  globalThis.fetch = async url => {
    assert.equal(String(url), "https://api.tavily.com/search");
    searchCalls++;
    return new Response(JSON.stringify({ results: [{
      title: "Fonte atual de teste", url: "https://example.com/current",
      content: "Informação externa atual de teste.", score: 0.99
    }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  env.AI.run = async (_model, options) => {
    modelSystemPrompt = options.messages[0].content;
    return { response: "Resposta baseada na fonte consultada." };
  };
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      body: { messages: [{ role: "user", content: "Quais são os códigos ativos do Attack on Titan Revolution?" }] }
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(searchCalls, 1);
    assert.equal(body.webSearch.attempted, true);
    assert.equal(body.webSearch.reason, "codigos_de_jogo");
    assert.equal(body.sources.length, 1);
    assert.match(modelSystemPrompt, /Fonte atual de teste/);
  } finally { globalThis.fetch = originalFetch; }
});

test("pesquisa web: não aciona Tavily para pergunta estável de cálculo/IMC", async () => {
  const env = makeMemoryEnv();
  const originalFetch = globalThis.fetch;
  let searchCalls = 0;
  let optionsPrompt = "";
  globalThis.fetch = async () => { searchCalls++; throw new Error("A pesquisa não deveria ser chamada"); };
  env.AI.run = async (_model, options) => {
    optionsPrompt = options.messages[0].content;
    return { response: "Faixa teórica para adultos: 58,6 a 78,9 kg." };
  };
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      body: { messages: [{ role: "user", content: "Tenho 1,78 m, qual é o intervalo de peso saudável pelo IMC?" }] }
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(searchCalls, 0);
    assert.equal(body.webSearch.attempted, false);
    assert.equal(body.webSearch.reason, "conhecimento_estavel_ou_calculo");
    assert.match(optionsPrompt, /18,5/);
  } finally { globalThis.fetch = originalFetch; }
});

test("pesquisa web: pedido explícito força pesquisa mesmo sem palavra temporal", async () => {
  const env = makeMemoryEnv();
  const originalFetch = globalThis.fetch;
  let searchCalls = 0;
  globalThis.fetch = async () => {
    searchCalls++;
    return new Response(JSON.stringify({ results: [{ title: "Fonte", url: "https://example.com/source", content: "Conteúdo" }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      body: { messages: [{ role: "user", content: "Explique a hipótese da panspermia e cite fontes." }] }
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(searchCalls, 1);
    assert.equal(body.webSearch.reason, "pedido_explicito");
  } finally { globalThis.fetch = originalFetch; }
});

test("pesquisa web: falha externa não impede resposta nem inventa fontes", async () => {
  const env = makeMemoryEnv();
  const originalFetch = globalThis.fetch;
  let prompt = "";
  globalThis.fetch = async () => new Response("limite", { status: 429 });
  env.AI.run = async (_model, options) => {
    prompt = options.messages[0].content;
    return { response: "Posso explicar o contexto geral, mas não confirmar os dados atuais." };
  };
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      body: { messages: [{ role: "user", content: "Quais são as notícias mais recentes sobre a missão Artemis?" }] }
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.sources.length, 0);
    assert.equal(body.webSearch.attempted, true);
    assert.equal(body.webSearch.available, false);
    assert.match(prompt, /não foi possível verificar/);
    assert.match(body.webSearch.error, /limite gratuito/);
  } finally { globalThis.fetch = originalFetch; }
});
