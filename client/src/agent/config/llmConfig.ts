import type { ValidatorLlmConfig } from "../../../../shared/src/types";

export type AgentLlmProvider = "none" | ValidatorLlmConfig["provider"];

export interface AgentLlmResolutionState {
  enabled: boolean;
  provider: AgentLlmProvider;
  model: string;
  openAiBaseUrl: string;
  aiCoreResourceGroup: string;
  aiCoreApiVersion: string;
  temperature: number;
  rateLimitRequestsPerMinute: number;
  enableInEditor: boolean;
  enableInTools: boolean;
}

export interface AgentLlmSecrets {
  openAiApiKey?: string;
  aiCoreServiceKey?: string;
}

export function resolveAgentLlmConfigFromState(
  state: AgentLlmResolutionState,
  secrets: AgentLlmSecrets,
  options?: { forEditor?: boolean; forTools?: boolean },
): ValidatorLlmConfig | undefined {
  if (!state.enabled || state.provider === "none") {
    return undefined;
  }

  if (options?.forTools && !state.enableInTools) {
    return undefined;
  }

  if (options?.forEditor && !state.enableInEditor) {
    return undefined;
  }

  const model = state.model.trim();
  if (!model) {
    return undefined;
  }

  const temperature = Number.isFinite(state.temperature) ? state.temperature : 0;
  const rpm = Number.isFinite(state.rateLimitRequestsPerMinute) ? state.rateLimitRequestsPerMinute : 0;
  const rateLimit = rpm > 0 ? { requestsPerMinute: rpm, autoRetry: true } : undefined;

  if (state.provider === "openai-compatible") {
    const openAiApiKey = secrets.openAiApiKey?.trim();
    const openAiBaseUrl = state.openAiBaseUrl.trim();

    if (!openAiApiKey || !openAiBaseUrl) {
      return undefined;
    }

    return {
      provider: "openai-compatible",
      model,
      openAiApiKey,
      openAiBaseUrl,
      temperature,
      rateLimit,
    };
  }

  const aiCoreServiceKey = secrets.aiCoreServiceKey?.trim();
  const aiCoreResourceGroup = state.aiCoreResourceGroup.trim();
  const aiCoreApiVersion = state.aiCoreApiVersion.trim();

  if (!aiCoreServiceKey || !aiCoreResourceGroup || !aiCoreApiVersion) {
    return undefined;
  }

  return {
    provider: "sap-ai-core",
    model,
    aiCoreServiceKey,
    aiCoreResourceGroup,
    aiCoreApiVersion,
    temperature,
    rateLimit,
  };
}
