const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { buildAmvGenerateOrdPrompt, buildAmvRepairLoopPrompt } = requireDist(
  "server",
  "agent",
  "mcp-resources",
  "mcpPrompts.js",
);

const {
  buildAmvCurrentConfigJson,
  buildAmvDocumentTypeCatalogJson,
  buildAmvGenerateOrdWorkflowMarkdown,
  buildAmvOverviewMarkdown,
  buildAmvRepairWorkflowMarkdown,
  stringifyJson,
} = requireDist("server", "agent", "mcp-resources", "mcpResources.js");

const { buildRuntimeDiagnosticsMarkdown, buildRuntimeStatusJson } = requireDist(
  "server",
  "agent",
  "mcp-resources",
  "mcpRuntimeStatus.js",
);

const { buildCurrentSessionJson, buildSessionHistoryJson, buildSessionOverviewMarkdown } = requireDist(
  "server",
  "agent",
  "mcp-resources",
  "mcpSessionResources.js",
);

const { clearSessionState, getSessionSummary, recordFixSnapshot, recordValidationSnapshot } = requireDist(
  "server",
  "agent",
  "mcp-resources",
  "mcpSessionState.js",
);

const { capArray, summarizePayloadLimits, truncateText } = requireDist("server", "agent", "mcp", "mcpPayloadLimits.js");

function summary(overrides = {}) {
  return {
    total: 0,
    error: 0,
    warn: 0,
    info: 0,
    hint: 0,
    fixable: 0,
    ...overrides,
  };
}

function resourceLink(uri = "api-metadata-validator://overview") {
  return {
    uri,
    name: "Overview",
    title: "Overview",
    description: null,
    mimeType: "text/markdown",
  };
}

suite("mcp resource and prompt contracts", () => {
  setup(() => {
    clearSessionState();
  });

  test("builds repair-loop prompt with defaults and user-controlled workflow text", () => {
    const prompt = buildAmvRepairLoopPrompt({});

    assert.strictEqual(prompt.messages.length, 1);
    assert.strictEqual(prompt.messages[0].role, "user");
    assert.match(prompt.messages[0].content.text, /get_ruleset_metadata/);
    assert.match(prompt.messages[0].content.text, /validate_api_metadata/);
    assert.match(prompt.messages[0].content.text, /summary\.error is 0/);
  });

  test("builds ORD generation prompt with custom arguments", () => {
    const prompt = buildAmvGenerateOrdPrompt({
      targetFilePath: "./generated/ord.json",
      ruleset: "sap:core:v1",
      productName: "Demo Product",
      packageName: "demo-package",
    });

    const text = prompt.messages[0].content.text;

    assert.match(text, /generated\/ord\.json/);
    assert.match(text, /Demo Product/);
    assert.match(text, /demo-package/);
    assert.match(text, /validate_api_metadata/);
  });

  test("builds overview and workflow resources", () => {
    const overview = buildAmvOverviewMarkdown({ defaultRuleset: "sap:core:v1" });
    const repair = buildAmvRepairWorkflowMarkdown({ defaultRuleset: "sap:core:v1" });
    const generateOrd = buildAmvGenerateOrdWorkflowMarkdown({ defaultRuleset: "sap:core:v1" });

    assert.match(overview, /API Metadata Validator MCP Resources/);
    assert.match(overview, /validate_api_metadata/);
    assert.match(repair, /Repair Workflow/);
    assert.match(repair, /summary\.error/);
    assert.match(generateOrd, /ORD Generation Workflow/);
  });

  test("builds current config resource without secrets", () => {
    const config = buildAmvCurrentConfigJson({
      workspaceRoot: "/repo",
      pkgName: "@sap/api-metadata-validator",
      defaultRuleset: "sap:core:v1",
      aiEnabled: true,
      provider: "openai-compatible",
      model: "gpt-test",
      roots: [{ uri: "file:///repo", name: "repo", fsPath: "/repo" }],
    });

    assert.strictEqual(config.serverName, "api-metadata-validator");
    assert.strictEqual(config.workspaceRoot, "/repo");
    assert.strictEqual(config.ai.enabled, true);
    assert.strictEqual(config.ai.provider, "openai-compatible");
    assert.strictEqual(JSON.stringify(config).includes("api-key"), false);
  });

  test("builds document type catalog", () => {
    const catalog = buildAmvDocumentTypeCatalogJson();

    assert.ok(Array.isArray(catalog.documentTypes));
    assert.ok(catalog.documentTypes.includes("openapi3"));
    assert.ok(catalog.documentTypes.includes("ordDocument"));
  });

  test("stringifies JSON with indentation", () => {
    assert.strictEqual(stringifyJson({ a: 1 }), '{\n  "a": 1\n}');
  });

  test("builds runtime status and diagnostics", () => {
    const input = {
      serverName: "api-metadata-validator",
      serverVersion: "0.0.1",
      workspaceRoot: "/repo",
      packageName: "@sap/api-metadata-validator",
      defaultRuleset: "sap:core:v1",
      roots: [{ uri: "file:///repo", fsPath: "/repo" }],
      ai: {
        enabled: true,
        provider: "openai-compatible",
        model: "gpt-test",
      },
      sampling: {
        supported: false,
        toolUseSupported: false,
      },
      elicitation: {
        supported: false,
        form: false,
        url: false,
      },
      session: {
        historyCount: 0,
        latestKinds: [],
      },
    };

    const status = buildRuntimeStatusJson(input);
    const markdown = buildRuntimeDiagnosticsMarkdown(input);

    assert.strictEqual(status.health.ready, true);
    assert.strictEqual(status.clientCapabilities.roots.supported, true);
    assert.strictEqual(status.ai.provider, "openai-compatible");
    assert.match(markdown, /Runtime Diagnostics/);
    assert.match(markdown, /api-metadata-validator/);
  });

  test("records validation and fix snapshots in session resources", () => {
    recordValidationSnapshot({
      sourceFilePath: "/repo/openapi.yaml",
      resolvedFilePath: "/repo/openapi.yaml",
      resolvedWorkspaceRoot: "/repo",
      ruleset: "sap:core:v1",
      valid: false,
      summary: summary({ total: 1, error: 1, fixable: 1 }),
      message: "Validation failed",
      relatedResources: [resourceLink()],
    });

    recordFixSnapshot({
      sourceFilePath: "/repo/openapi.yaml",
      resolvedFilePath: "/repo/openapi.yaml",
      resolvedWorkspaceRoot: "/repo",
      ruleset: "sap:core:v1",
      fileWritten: true,
      appliedCount: 1,
      skippedCount: 0,
      beforeValidation: {
        valid: false,
        summary: summary({ total: 1, error: 1, fixable: 1 }),
      },
      afterValidation: {
        valid: true,
        summary: summary(),
      },
      relatedResources: [resourceLink()],
    });

    const current = buildCurrentSessionJson();
    const history = buildSessionHistoryJson();
    const overview = buildSessionOverviewMarkdown();
    const sessionSummary = getSessionSummary();

    assert.strictEqual(current.latestValidation.valid, false);
    assert.strictEqual(current.latestFixes.appliedCount, 1);
    assert.strictEqual(history.totalEntries, 2);
    assert.strictEqual(sessionSummary.latestValidation, "present");
    assert.strictEqual(sessionSummary.latestFixes, "present");
    assert.match(overview, /Session Context/);
  });

  test("clears session state", () => {
    recordValidationSnapshot({
      sourceFilePath: "/repo/openapi.yaml",
      resolvedFilePath: "/repo/openapi.yaml",
      resolvedWorkspaceRoot: "/repo",
      ruleset: "sap:core:v1",
      valid: true,
      summary: summary(),
      message: null,
      relatedResources: [],
    });

    clearSessionState();

    const current = buildCurrentSessionJson();
    const history = buildSessionHistoryJson();

    assert.strictEqual(current.latestValidation, null);
    assert.strictEqual(history.totalEntries, 0);
  });

  test("applies payload limits", () => {
    const short = truncateText("hello", 10);
    const long = truncateText("abcdefghijklmnop", 5);
    const capped = capArray([1, 2, 3], 2);
    const limits = summarizePayloadLimits();

    assert.deepStrictEqual(short, {
      text: "hello",
      truncated: false,
      originalLength: 5,
    });
    assert.strictEqual(long.truncated, true);
    assert.match(long.text, /truncated/);
    assert.deepStrictEqual(capped, {
      items: [1, 2],
      truncated: true,
      originalCount: 3,
    });
    assert.ok(limits.maxFindingsInOutput > 0);
  });
});
