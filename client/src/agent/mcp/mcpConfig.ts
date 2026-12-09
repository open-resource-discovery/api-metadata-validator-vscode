import type { AgentSettingsState } from "../config/config";

export const MCP_PROVIDER_ID = "amv.localMcp";
export const MCP_SERVER_LABEL = "API Metadata Validator";
export const MCP_EXTERNAL_SERVER_NAME = "api-metadata-validator";
export const MCP_RESOURCE_SCHEME = "api-metadata-validator://";

export type ExternalMcpTarget = "cline" | "claude-code";

export function buildMcpVersion(state: AgentSettingsState, extensionVersion: string): string {
  return [
    extensionVersion || "0.0.0",
    state.provider,
    state.model.trim() || "no-model",
    state.enableInTools ? "tools-ai" : "tools-no-ai",
  ].join(":");
}

export function getExternalConfigFileHint(target: ExternalMcpTarget): string {
  return target === "cline" ? "Cline MCP settings" : "Claude Code MCP settings";
}

export function buildBaseEnv(
  state: AgentSettingsState,
  workspaceRoot?: string,
  defaultRuleset?: string,
): Record<string, string | number> {
  const env: Record<string, string | number> = {
    AMV_ENABLE_AI_RULES: state.enabled && state.enableInTools ? "1" : "0",
    AMV_AGENT_TEMPERATURE: String(state.temperature ?? 0),
    AMV_AGENT_RPM: String(state.rateLimitRequestsPerMinute ?? 60),
    AMV_DEFAULT_RULESET: (defaultRuleset || "sap:core:v1").trim(),
  };

  if (workspaceRoot) {
    env.AMV_WORKSPACE_ROOT = workspaceRoot;
  }

  if (state.provider !== "none") {
    env.AMV_AGENT_PROVIDER = state.provider;
  }

  if (state.model.trim()) {
    env.AMV_AGENT_MODEL = state.model.trim();
  }

  if (state.provider === "openai-compatible" && state.openAiBaseUrl.trim()) {
    env.AMV_OPENAI_BASE_URL = state.openAiBaseUrl.trim();
  }

  if (state.provider === "sap-ai-core") {
    if (state.aiCoreResourceGroup.trim()) {
      env.AMV_AICORE_RESOURCE_GROUP = state.aiCoreResourceGroup.trim();
    }

    if (state.aiCoreApiVersion.trim()) {
      env.AMV_AICORE_API_VERSION = state.aiCoreApiVersion.trim();
    }
  }

  return env;
}

export function buildExternalConfigJson(params: {
  launcherPath: string;
  workspaceRoot?: string;
  state: AgentSettingsState;
  target: ExternalMcpTarget;
  defaultRuleset?: string;
}): string {
  const { launcherPath, workspaceRoot, state } = params;

  const env: Record<string, string | number> = buildBaseEnv(
    state,
    workspaceRoot ?? "<absolute-workspace-path>",
    params.defaultRuleset ?? "sap:core:v1",
  );

  if (state.enabled && state.enableInTools) {
    if (state.provider === "openai-compatible") {
      env.AMV_OPENAI_API_KEY = "<paste-openai-api-key>";
      env.AMV_OPENAI_BASE_URL = state.openAiBaseUrl.trim() || "https://api.openai.com";
      env.AMV_AGENT_MODEL = state.model.trim() || "<set-model>";
    } else if (state.provider === "sap-ai-core") {
      env.AMV_AICORE_SERVICE_KEY = "<paste-sap-ai-core-service-key-json>";
      env.AMV_AICORE_RESOURCE_GROUP = state.aiCoreResourceGroup.trim() || "default";
      env.AMV_AICORE_API_VERSION = state.aiCoreApiVersion.trim() || "2024-12-01-preview";
      env.AMV_AGENT_MODEL = state.model.trim() || "<set-model>";
    }
  }

  return JSON.stringify(
    {
      mcpServers: {
        [MCP_EXTERNAL_SERVER_NAME]: {
          command: "node",
          args: [launcherPath],
          env,
        },
      },
    },
    null,
    2,
  );
}

export function buildMcpSetupHelpText(): string {
  return [
    "API Metadata Validator MCP setup",
    "",
    "Server name:",
    MCP_EXTERNAL_SERVER_NAME,
    "",
    "Available tools:",
    "- validate_api_metadata",
    "- get_ruleset_metadata",
    "- apply_api_metadata_validator_fixes",
    "- suggest_api_metadata_repair",
    "- collect_api_metadata_repair_context",
    "- get_api_metadata_validator_runtime_status",
    "- clear_api_metadata_validator_session_context",
    "",
    "Available prompts:",
    "- api_metadata_validator_repair_loop",
    "- api_metadata_validator_generate_ord",
    "",
    "Available resources:",
    `- ${MCP_RESOURCE_SCHEME}overview`,
    `- ${MCP_RESOURCE_SCHEME}config/current`,
    `- ${MCP_RESOURCE_SCHEME}session/current`,
    `- ${MCP_RESOURCE_SCHEME}session/history`,
    `- ${MCP_RESOURCE_SCHEME}session/overview`,
    `- ${MCP_RESOURCE_SCHEME}runtime/status`,
    `- ${MCP_RESOURCE_SCHEME}runtime/diagnostics`,
    `- ${MCP_RESOURCE_SCHEME}rulesets/index`,
    `- ${MCP_RESOURCE_SCHEME}document-types/index`,
    `- ${MCP_RESOURCE_SCHEME}workflows/repair-loop`,
    `- ${MCP_RESOURCE_SCHEME}workflows/generate-ord`,
    `- ${MCP_RESOURCE_SCHEME}workflows/sampling-repair-assist`,
    `- ${MCP_RESOURCE_SCHEME}workflows/elicitation-repair-context`,
    `- ${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/summary`,
    `- ${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/document-types/{documentType}`,
    "",
    "Important:",
    "After adding the MCP config to Cline or Claude Code, reload the MCP servers or start a new chat or session.",
    "If the client says the server is not connected, it means the config exists but the current session has not loaded that server yet.",
    "",
    "Prompt usage idea:",
    "- api_metadata_validator_repair_loop: reusable validate -> fix -> revalidate workflow",
    "- api_metadata_validator_generate_ord: reusable generate -> validate -> fix ORD workflow",
    "",
    "Resource usage idea:",
    `- read ${MCP_RESOURCE_SCHEME}overview for server context`,
    `- read ${MCP_RESOURCE_SCHEME}config/current for active non-secret config`,
    `- read ${MCP_RESOURCE_SCHEME}rulesets/index for available rulesets`,
    `- read ${MCP_RESOURCE_SCHEME}document-types/index for available document types`,
    `- read ${MCP_RESOURCE_SCHEME}rulesets/sap:core:v1/summary for a ruleset overview`,
    `- read ${MCP_RESOURCE_SCHEME}rulesets/sap:core:v1/document-types/ordDocument for ORD-specific rule context`,
    `- read ${MCP_RESOURCE_SCHEME}workflows/sampling-repair-assist for sampling-based repair assistance`,
    `- read ${MCP_RESOURCE_SCHEME}session/current for current session snapshot`,
    `- read ${MCP_RESOURCE_SCHEME}session/history for session history`,
    `- read ${MCP_RESOURCE_SCHEME}session/overview for session overview`,
    `- read ${MCP_RESOURCE_SCHEME}runtime/status for runtime status`,
    `- read ${MCP_RESOURCE_SCHEME}runtime/diagnostics for runtime diagnostics`,
    "",
    "Completion note:",
    "- prompt arguments such as ruleset and documentType may offer suggestions depending on the MCP client UI",
    "",
    "Workspace context note:",
    "- the API Metadata Validator MCP server can use client workspace roots when supported by the MCP host",
    "- explicit workspaceRoot input still works as a fallback",
    "",
    "Sampling assist note:",
    "- suggest_api_metadata_repair is optional and depends on MCP client sampling support",
    "- use it only after deterministic API Metadata Validator fixes were exhausted",
    "",
    "Elicitation note:",
    "- collect_api_metadata_repair_context is optional and depends on MCP client elicitation support",
    "- use it only for non-sensitive missing repair context such as namespace or package preferences",
    "",
    "Session context note:",
    "- session resources expose recent validation and repair state for the running MCP server session",
    "- this context is read-only and in-memory",
    "",
    "Runtime status note:",
    "- use get_api_metadata_validator_runtime_status or the runtime resources for fast diagnostics",
    "- useful for checking roots, sampling, elicitation, AI config, and session activity",
    "",
    "Operational note:",
    "- use get_api_metadata_validator_runtime_status for quick health and capability checks",
    "- use clear_api_metadata_validator_session_context to reset in-memory session state without restarting the MCP server",
    "",
    "Payload guardrail note:",
    "- large API Metadata Validator outputs may be truncated intentionally",
    "- use session and resource links for stable follow-up context instead of assuming unlimited tool payload size",
    "",
    "MVP note:",
    "- this is the current API Metadata Validator agentic-first MVP scope",
    "- broader automation and productization can be added later",
  ].join("\n");
}
