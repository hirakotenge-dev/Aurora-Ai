/**
 * AURORA — extensible capability registry.
 *
 * Keeps model-visible tool schemas separate from their server-side handlers.
 * Register only capabilities explicitly enabled by the application.
 */

const NAME_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createCapabilityRegistry(capabilities = []) {
  const entries = new Map();

  for (const capability of capabilities) {
    if (!capability || typeof capability !== "object") {
      throw new TypeError("Capability must be an object.");
    }

    const { name, description, parameters, execute } = capability;
    if (typeof name !== "string" || !NAME_PATTERN.test(name)) {
      throw new TypeError("Capability name is invalid.");
    }
    if (entries.has(name)) {
      throw new Error("Duplicate capability: " + name);
    }
    if (typeof description !== "string" || !description.trim()) {
      throw new TypeError("Capability description is required.");
    }
    if (!parameters || parameters.type !== "object" || typeof parameters !== "object") {
      throw new TypeError("Capability parameters must be a JSON object schema.");
    }
    if (typeof execute !== "function") {
      throw new TypeError("Capability handler must be a function.");
    }

    entries.set(name, Object.freeze({
      name,
      description: description.trim(),
      parameters: cloneJson(parameters),
      execute
    }));
  }

  return Object.freeze({
    has(name) {
      return entries.has(name);
    },

    definitions() {
      return [...entries.values()].map(({ name, description, parameters }) => ({
        type: "function",
        function: {
          name,
          description,
          parameters: cloneJson(parameters)
        }
      }));
    },

    async execute(name, args, context) {
      const capability = entries.get(name);
      if (!capability) {
        throw new Error("Capability is not registered.");
      }
      if (args === null || typeof args !== "object" || Array.isArray(args)) {
        throw new TypeError("Capability arguments must be an object.");
      }
      return await capability.execute(args, context);
    }
  });
}
