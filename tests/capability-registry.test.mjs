import test from "node:test";
import assert from "node:assert/strict";
import { createCapabilityRegistry } from "../src/agent/capability-registry.mjs";

test("registers capabilities and exposes model tool definitions", () => {
  const registry = createCapabilityRegistry([{
    name: "calculate",
    description: "Calculates a numeric expression.",
    parameters: {
      type: "object",
      properties: { expression: { type: "string" } },
      required: ["expression"]
    },
    execute: async ({ expression }) => ({ expression })
  }]);

  assert.equal(registry.has("calculate"), true);
  assert.equal(registry.has("unknown"), false);
  assert.deepEqual(registry.definitions(), [{
    type: "function",
    function: {
      name: "calculate",
      description: "Calculates a numeric expression.",
      parameters: {
        type: "object",
        properties: { expression: { type: "string" } },
        required: ["expression"]
      }
    }
  }]);
});

test("dispatches only registered capabilities and passes server context", async () => {
  const context = { requestId: "test-request" };
  const registry = createCapabilityRegistry([{
    name: "read_status",
    description: "Reads status.",
    parameters: { type: "object", properties: {} },
    execute: async (args, receivedContext) => ({
      args,
      sameContext: receivedContext === context
    })
  }]);

  assert.deepEqual(
    await registry.execute("read_status", {}, context),
    { args: {}, sameContext: true }
  );
  await assert.rejects(
    registry.execute("unregistered", {}, context),
    /not registered/
  );
});

test("rejects duplicate names and invalid capability contracts", () => {
  const valid = {
    name: "read_status",
    description: "Reads status.",
    parameters: { type: "object", properties: {} },
    execute: async () => ({ ok: true })
  };

  assert.throws(
    () => createCapabilityRegistry([valid, valid]),
    /Duplicate capability/
  );
  assert.throws(
    () => createCapabilityRegistry([{ ...valid, execute: null }]),
    /handler must be a function/
  );
  assert.throws(
    () => createCapabilityRegistry([{ ...valid, name: "Bad Name" }]),
    /name is invalid/
  );
});

test("returns independent schema copies and rejects non-object arguments", async () => {
  const registry = createCapabilityRegistry([{
    name: "read_status",
    description: "Reads status.",
    parameters: { type: "object", properties: {} },
    execute: async () => ({ ok: true })
  }]);

  const first = registry.definitions();
  first[0].function.name = "tampered";
  assert.equal(registry.definitions()[0].function.name, "read_status");

  await assert.rejects(
    registry.execute("read_status", ["not", "an", "object"], {}),
    /arguments must be an object/
  );
});
