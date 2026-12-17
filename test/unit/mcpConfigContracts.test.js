const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const {
  MCP_EXTERNAL_SERVER_NAME,
  buildBaseEnv,
  buildExternalConfigJson,
  buildMcpSetupHelpText,
  buildMcpVersion,
  getExternalConfigFileHint,
} = requireDist("client", "agent", "mcp", "mcpConfig.js");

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
    hasOpenAiApiKey: true,
    hasSapAiServiceKey: false,
    exposeMcpToVsCode: false,
    ...overrides,
  };
}

suite("mcp config contracts", () => {
  test("builds MCP version from extension version and agent state", () => {
    assert.strictEqual(
      buildMcpVersion(state({ model: "gpt-4.1" }), "0.0.1"),
      "0.0.1:openai-compatible:gpt-4.1:tools-ai",
    );
    assert.strictEqual(
      buildMcpVersion(state({ model: "", enableInTools: false }), ""),
      "0.0.0:openai-compatible:no-model:tools-no-ai",
    );
  });

  test("builds base env without secrets", () => {
    const env = buildBaseEnv(state(), "/repo", "sap:core:v1");

    assert.deepStrictEqual(env, {
      AMV_ENABLE_AI_RULES: "1",
      AMV_AGENT_TEMPERATURE: "0",
      AMV_AGENT_RPM: "60",
      AMV_DEFAULT_RULESET: "sap:core:v1",
      AMV_WORKSPACE_ROOT: "/repo",
      AMV_AGENT_PROVIDER: "openai-compatible",
      AMV_AGENT_MODEL: "gpt-test",
      AMV_OPENAI_BASE_URL: "https://api.example.test",
    });

    assert.strictEqual(Object.prototype.hasOwnProperty.call(env, "AMV_OPENAI_API_KEY"), false);
  });

  test("disables AI rules when tools AI is disabled", () => {
    const env = buildBaseEnv(state({ enableInTools: false }), "/repo", "sap:core:v1");

    assert.strictEqual(env.AMV_ENABLE_AI_RULES, "0");
  });

  test("builds external OpenAI-compatible config with placeholder secret only", () => {
    const json = buildExternalConfigJson({
      launcherPath: "/launcher/amv-mcp-launcher.cjs",
      workspaceRoot: "/repo",
      state: state(),
      target: "cline",
      defaultRuleset: "sap:core:v1",
    });

    const parsed = JSON.parse(json);
    const server = parsed.mcpServers[MCP_EXTERNAL_SERVER_NAME];

    assert.strictEqual(server.command, "node");
    assert.deepStrictEqual(server.args, ["/launcher/amv-mcp-launcher.cjs"]);
    assert.strictEqual(server.env.AMV_OPENAI_API_KEY, "<paste-openai-api-key>");
    assert.strictEqual(server.env.AMV_OPENAI_BASE_URL, "https://api.example.test");
    assert.strictEqual(server.env.AMV_WORKSPACE_ROOT, "/repo");
    assert.strictEqual(json.includes("real-secret"), false);
  });

  test("builds external SAP AI Core config with placeholder service key only", () => {
    const json = buildExternalConfigJson({
      launcherPath: "/launcher/amv-mcp-launcher.cjs",
      workspaceRoot: "/repo",
      state: state({
        provider: "sap-ai-core",
        model: "deployment",
        aiCoreResourceGroup: "rg",
        hasOpenAiApiKey: false,
        hasSapAiServiceKey: true,
      }),
      target: "claude-code",
      defaultRuleset: "sap:core:v1",
    });

    const parsed = JSON.parse(json);
    const env = parsed.mcpServers[MCP_EXTERNAL_SERVER_NAME].env;

    assert.strictEqual(env.AMV_AICORE_SERVICE_KEY, "<paste-sap-ai-core-service-key-json>");
    assert.strictEqual(env.AMV_AICORE_RESOURCE_GROUP, "rg");
    assert.strictEqual(env.AMV_AGENT_MODEL, "deployment");
    assert.strictEqual(json.includes("clientsecret"), false);
  });

  test("does not include provider placeholders when agent integrations are disabled", () => {
    const json = buildExternalConfigJson({
      launcherPath: "/launcher/amv-mcp-launcher.cjs",
      state: state({ enabled: false }),
      target: "cline",
      defaultRuleset: "sap:core:v1",
    });

    const env = JSON.parse(json).mcpServers[MCP_EXTERNAL_SERVER_NAME].env;

    assert.strictEqual(env.AMV_ENABLE_AI_RULES, "0");
    assert.strictEqual(Object.prototype.hasOwnProperty.call(env, "AMV_OPENAI_API_KEY"), false);
  });

  test("returns target-specific config hints", () => {
    assert.strictEqual(getExternalConfigFileHint("cline"), "Cline MCP settings");
    assert.strictEqual(getExternalConfigFileHint("claude-code"), "Claude Code MCP settings");
  });

  test("setup help lists key tools, prompts, and resources", () => {
    const help = buildMcpSetupHelpText();

    assert.match(help, /validate_api_metadata/);
    assert.match(help, /get_ruleset_metadata/);
    assert.match(help, /api_metadata_validator_repair_loop/);
    assert.match(help, /api-metadata-validator:\/\/runtime\/status/);
    assert.match(help, /api-metadata-validator:\/\/session\/current/);
  });
});
