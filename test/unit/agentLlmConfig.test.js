const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { resolveAgentLlmConfigFromState } = requireDist("client", "agent", "config", "llmConfig.js");

function state(overrides = {}) {
  return {
    enabled: true,
    provider: "openai-compatible",
    model: "gpt-test",
    openAiBaseUrl: "https://api.example.test",
    aiCoreResourceGroup: "default",
    aiCoreApiVersion: "2024-12-01-preview",
    temperature: 0,
    rateLimitRequestsPerMinute: 60,
    enableInEditor: false,
    enableInTools: true,
    ...overrides,
  };
}

suite("agent llm config resolution", () => {
  test("returns undefined when agent integrations are disabled", () => {
    const result = resolveAgentLlmConfigFromState(
      state({ enabled: false }),
      { openAiApiKey: "secret" },
      { forTools: true },
    );

    assert.strictEqual(result, undefined);
  });

  test("returns undefined when provider is none", () => {
    const result = resolveAgentLlmConfigFromState(
      state({ provider: "none" }),
      { openAiApiKey: "secret" },
      { forTools: true },
    );

    assert.strictEqual(result, undefined);
  });

  test("respects tools enablement gate", () => {
    const result = resolveAgentLlmConfigFromState(
      state({ enableInTools: false }),
      { openAiApiKey: "secret" },
      { forTools: true },
    );

    assert.strictEqual(result, undefined);
  });

  test("respects editor enablement gate", () => {
    const result = resolveAgentLlmConfigFromState(
      state({ enableInEditor: false }),
      { openAiApiKey: "secret" },
      { forEditor: true },
    );

    assert.strictEqual(result, undefined);
  });

  test("builds OpenAI-compatible config when model, base URL, and secret are present", () => {
    const result = resolveAgentLlmConfigFromState(
      state({
        provider: "openai-compatible",
        model: "gpt-4.1-mini",
        openAiBaseUrl: "https://api.openai.test",
        temperature: 0.2,
        rateLimitRequestsPerMinute: 30,
      }),
      { openAiApiKey: "openai-secret" },
      { forTools: true },
    );

    assert.deepStrictEqual(result, {
      provider: "openai-compatible",
      model: "gpt-4.1-mini",
      openAiApiKey: "openai-secret",
      openAiBaseUrl: "https://api.openai.test",
      temperature: 0.2,
      rateLimit: {
        requestsPerMinute: 30,
        autoRetry: true,
      },
    });
  });

  test("does not build OpenAI-compatible config without secret", () => {
    const result = resolveAgentLlmConfigFromState(state({ provider: "openai-compatible" }), {}, { forTools: true });

    assert.strictEqual(result, undefined);
  });

  test("builds SAP AI Core config when model, service key, resource group, and API version are present", () => {
    const result = resolveAgentLlmConfigFromState(
      state({
        provider: "sap-ai-core",
        model: "aicore-deployment",
        aiCoreResourceGroup: "rg",
        aiCoreApiVersion: "2024-12-01-preview",
        temperature: 0,
        rateLimitRequestsPerMinute: 10,
      }),
      { aiCoreServiceKey: '{"clientid":"id"}' },
      { forTools: true },
    );

    assert.deepStrictEqual(result, {
      provider: "sap-ai-core",
      model: "aicore-deployment",
      aiCoreServiceKey: '{"clientid":"id"}',
      aiCoreResourceGroup: "rg",
      aiCoreApiVersion: "2024-12-01-preview",
      temperature: 0,
      rateLimit: {
        requestsPerMinute: 10,
        autoRetry: true,
      },
    });
  });

  test("does not build SAP AI Core config without service key", () => {
    const result = resolveAgentLlmConfigFromState(state({ provider: "sap-ai-core" }), {}, { forTools: true });

    assert.strictEqual(result, undefined);
  });
});
