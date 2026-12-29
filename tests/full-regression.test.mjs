import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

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
          all: async () => ({ results: memories.slice() }),
          bind(...params) {
            return {
              all: async () => ({ results: memories.filter(item => item.content === params[0]) }),
              first: async () => {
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

test("interface: mantém navegação, áreas, conexão, exportação e PWA", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const requiredIds = [
    "dashboardDrawer", "edgeHandle", "home", "memory", "projects", "tasks",
    "automations", "settings", "chatForm", "messageInput", "webSearchBtn",
    "memoryForm", "projectForm", "taskForm", "apiEndpoint", "apiToken",
    "saveApiBtn", "testApiBtn", "exportBtn", "clearBtn"
  ];
  for (const id of requiredIds) assert.match(html, new RegExp('id="' + id + '"'));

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
  assert.match(html, /webSearchEnabled=!webSearchEnabled/);
  assert.match(html, /healthData\.model/);
  assert.match(html, /endpoint\+'\\/chat'/);
  assert.match(html, /endpoint\+'\\/tasks'/);
  assert.match(html, /endpoint\+'\\/memory'/);
  assert.match(html, /rel='noopener noreferrer'/);
  assert.match(html, /aurora-dados\.json/);
  assert.match(html, /Apagar conversas, memórias locais, projetos e tarefas/);
  assert.match(html, /Área reservada para integrações futuras/);
  assert.match(html, /serviceWorker\.register/);
});
