import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const { default: worker } = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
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

function makeRequest({ webSearch = false, origin = ORIGIN, authorized = true } = {}) {
  return new Request("https://aurora-test.workers.dev/chat", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: authorized ? "Bearer " + ACCESS_KEY : "",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      webSearch,
      messages: [{ role: "user", content: "Consegue códigos de Attack on Titan Revolution?" }]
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
    const response = await worker.fetch(makeRequest({ webSearch: false }), env);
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
    assert.equal(input.tool_choice, "none");
    const toolMessage = input.messages.find(message => message.role === "tool");
    receivedToolResult = JSON.parse(toolMessage.content);
    return { response: "O resultado é 30." };
  };

  try {
    const response = await worker.fetch(makeRequest({ webSearch: false }), env);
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
    const response = await worker.fetch(makeRequest({ webSearch: false }), env);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.ok(toolOutput.error);
    assert.deepEqual(body.toolsUsed, [{ name: "calculate", success: false }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
