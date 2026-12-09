function range(line = 0, character = 0) {
  return {
    start: { line, character },
    end: { line, character: character + 5 },
  };
}

function issue(overrides = {}) {
  return {
    id: "issue-1",
    rootUri: "file:///repo/openapi.yaml",
    sourceUri: "file:///repo/openapi.yaml",
    code: "sap-oas-operation-summary",
    message: "Operation summary is missing.",
    severity: "error",
    range: range(),
    documentationUrl: "https://example.test/rules/sap-oas-operation-summary",
    ...overrides,
  };
}

function rule(overrides = {}) {
  return {
    code: "sap-oas-operation-summary",
    severity: "error",
    weight: 1,
    description: "Operations should provide a clear summary.",
    remedy: "Add a concise operation summary.",
    documentationUrl: "https://example.test/rules/sap-oas-operation-summary",
    formats: ["isOpenAPIV3"],
    ...overrides,
  };
}

function agentSettings(overrides = {}) {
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
    showActivityBarEntry: true,
    showSecondarySidebarEntry: true,
    showStatusBarEntry: true,
    ...overrides,
  };
}

function baseState(overrides = {}) {
  return {
    activeUri: null,
    activeLabel: null,
    meta: null,
    policyOptions: [
      { id: "sap:core:v1", label: "SAP Core v1 (Stable, recommended)" },
      { id: "sap:base:v1", label: "SAP Base v1" },
    ],
    selectedPolicy: "sap:core:v1",
    issues: [],
    counts: {
      error: 0,
      warn: 0,
      info: 0,
      total: 0,
      fixable: 0,
    },
    validation: {
      hasActiveFile: false,
      isSupported: false,
      hasResult: false,
      isValid: false,
      unfilteredTotal: 0,
      unfilteredFixable: 0,
    },
    rules: {
      isLoading: false,
      error: null,
      items: [],
      counts: {
        error: 0,
        warning: 0,
        info: 0,
      },
      enabledSeverities: ["error", "warning", "info"],
      query: "",
    },
    filter: {
      severities: {
        error: true,
        warn: true,
        info: true,
      },
      fixableOnly: false,
      query: "",
    },
    page: "details",
    agentSettings: null,
    uiMessage: null,
    ...overrides,
  };
}

function supportedDocumentState(overrides = {}) {
  return baseState({
    activeUri: "file:///repo/openapi.yaml",
    activeLabel: "openapi.yaml",
    meta: {
      fileType: "yaml",
      documentType: "openapi3",
      documentTypeLabel: "OpenAPI 3.x",
      policyLevel: "sap:core:v1",
      autoRun: true,
      run: "onType",
    },
    validation: {
      hasActiveFile: true,
      isSupported: true,
      hasResult: true,
      isValid: false,
      unfilteredTotal: 2,
      unfilteredFixable: 1,
    },
    issues: [
      issue({
        id: "issue-1",
        code: "sap-oas-operation-summary",
        severity: "error",
        message: "Operation summary is missing.",
        suggestion: {
          replacementText: "Get order by ID",
        },
      }),
      issue({
        id: "issue-2",
        code: "sap-oas-operation-description",
        severity: "warn",
        message: "Operation description is missing.",
        documentationUrl: null,
      }),
    ],
    counts: {
      error: 1,
      warn: 1,
      info: 0,
      total: 2,
      fixable: 1,
    },
    rules: {
      isLoading: false,
      error: null,
      items: [
        rule(),
        rule({
          code: "sap-oas-operation-description",
          severity: "warn",
          description: "Operations should provide a useful description.",
          documentationUrl: "https://example.test/rules/sap-oas-operation-description",
        }),
      ],
      counts: {
        error: 1,
        warning: 1,
        info: 0,
      },
      enabledSeverities: ["error", "warning", "info"],
      query: "",
    },
    ...overrides,
  });
}

function validDocumentState() {
  return supportedDocumentState({
    issues: [],
    counts: {
      error: 0,
      warn: 0,
      info: 0,
      total: 0,
      fixable: 0,
    },
    validation: {
      hasActiveFile: true,
      isSupported: true,
      hasResult: true,
      isValid: true,
      unfilteredTotal: 0,
      unfilteredFixable: 0,
    },
  });
}

function unsupportedDocumentState() {
  return baseState({
    activeLabel: "package.json",
    validation: {
      hasActiveFile: true,
      isSupported: false,
      hasResult: false,
      isValid: false,
      unfilteredTotal: 0,
      unfilteredFixable: 0,
    },
  });
}

module.exports = {
  agentSettings,
  baseState,
  issue,
  rule,
  supportedDocumentState,
  unsupportedDocumentState,
  validDocumentState,
};
