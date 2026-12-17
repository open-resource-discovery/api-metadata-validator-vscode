import * as vscode from "vscode";

import type { ValidatorLlmConfig } from "../../../../shared/src/types";
import { resolveAgentLlmConfigFromState } from "./llmConfig";

export type AmvLlmConfig = ValidatorLlmConfig;
export type AmvAgentProvider = "none" | AmvLlmConfig["provider"];

export interface AgentSettingsState {
  enabled: boolean;
  provider: AmvAgentProvider;
  model: string;
  openAiBaseUrl: string;
  aiCoreResourceGroup: string;
  aiCoreApiVersion: string;
  temperature: number;
  rateLimitRequestsPerMinute: number;
  enableInEditor: boolean;
  enableInTools: boolean;
  hasOpenAiApiKey: boolean;
  hasSapAiServiceKey: boolean;
  exposeMcpToVsCode: boolean;
  showActivityBarEntry: boolean;
  showSecondarySidebarEntry: boolean;
  showStatusBarEntry: boolean;
}

export interface AgentSettingsSavePayload {
  enabled: boolean;
  provider: AmvAgentProvider;
  model: string;
  openAiBaseUrl: string;
  aiCoreResourceGroup: string;
  aiCoreApiVersion: string;
  temperature: number;
  rateLimitRequestsPerMinute: number;
  enableInEditor: boolean;
  enableInTools: boolean;
  openAiApiKey?: string;
  aiCoreServiceKey?: string;
  exposeMcpToVsCode: boolean;
  showActivityBarEntry: boolean;
  showSecondarySidebarEntry: boolean;
  showStatusBarEntry: boolean;
}

const OPENAI_API_KEY_SECRET = "amv.agent.openAiApiKey";
const SAP_AICORE_SERVICE_KEY_SECRET = "amv.agent.aiCoreServiceKey";

export class AgentSettingsStore {
  constructor(private readonly context: vscode.ExtensionContext) {}

  private get config() {
    return vscode.workspace.getConfiguration("amv");
  }

  async read(): Promise<AgentSettingsState> {
    const [openAiApiKey, aiCoreServiceKey] = await Promise.all([
      this.context.secrets.get(OPENAI_API_KEY_SECRET),
      this.context.secrets.get(SAP_AICORE_SERVICE_KEY_SECRET),
    ]);

    return {
      enabled: this.config.get<boolean>("agent.enabled", true),
      provider: this.config.get<AmvAgentProvider>("agent.provider", "none"),
      model: this.config.get<string>("agent.model", ""),
      openAiBaseUrl: this.config.get<string>("agent.openAiBaseUrl", "https://api.openai.com"),
      aiCoreResourceGroup: this.config.get<string>("agent.aiCoreResourceGroup", "default"),
      aiCoreApiVersion: this.config.get<string>("agent.aiCoreApiVersion", "2024-12-01-preview"),
      temperature: this.config.get<number>("agent.temperature", 0),
      rateLimitRequestsPerMinute: this.config.get<number>("agent.rateLimitRequestsPerMinute", 60),
      enableInEditor: this.config.get<boolean>("agent.enableInEditor", false),
      enableInTools: this.config.get<boolean>("agent.enableInTools", true),
      hasOpenAiApiKey: !!openAiApiKey,
      hasSapAiServiceKey: !!aiCoreServiceKey,
      exposeMcpToVsCode: this.config.get<boolean>("agent.exposeMcpToVsCode", false),
      showActivityBarEntry: this.config.get<boolean>("ui.showActivityBarEntry", true),
      showSecondarySidebarEntry: this.config.get<boolean>("ui.showSecondarySidebarEntry", true),
      showStatusBarEntry: this.config.get<boolean>("ui.showStatusBarEntry", true),
    };
  }

  async save(payload: AgentSettingsSavePayload): Promise<AgentSettingsState> {
    const target = vscode.ConfigurationTarget.Global;

    await Promise.all([
      this.config.update("agent.enabled", payload.enabled, target),
      this.config.update("agent.provider", payload.provider, target),
      this.config.update("agent.model", payload.model.trim(), target),
      this.config.update("agent.openAiBaseUrl", payload.openAiBaseUrl.trim(), target),
      this.config.update("agent.aiCoreResourceGroup", payload.aiCoreResourceGroup.trim(), target),
      this.config.update("agent.aiCoreApiVersion", payload.aiCoreApiVersion.trim(), target),
      this.config.update("agent.temperature", payload.temperature, target),
      this.config.update("agent.rateLimitRequestsPerMinute", payload.rateLimitRequestsPerMinute, target),
      this.config.update("agent.enableInEditor", payload.enableInEditor, target),
      this.config.update("agent.enableInTools", payload.enableInTools, target),
      this.config.update("agent.exposeMcpToVsCode", payload.exposeMcpToVsCode, target),
      this.config.update("ui.showActivityBarEntry", payload.showActivityBarEntry, target),
      this.config.update("ui.showSecondarySidebarEntry", payload.showSecondarySidebarEntry, target),
      this.config.update("ui.showStatusBarEntry", payload.showStatusBarEntry, target),
    ]);

    if (typeof payload.openAiApiKey === "string" && payload.openAiApiKey.trim()) {
      await this.context.secrets.store(OPENAI_API_KEY_SECRET, payload.openAiApiKey.trim());
    }

    if (typeof payload.aiCoreServiceKey === "string" && payload.aiCoreServiceKey.trim()) {
      await this.context.secrets.store(SAP_AICORE_SERVICE_KEY_SECRET, payload.aiCoreServiceKey.trim());
    }

    return this.read();
  }

  async clearSecret(kind: "openAiApiKey" | "aiCoreServiceKey"): Promise<AgentSettingsState> {
    if (kind === "openAiApiKey") {
      await this.context.secrets.delete(OPENAI_API_KEY_SECRET);
    } else {
      await this.context.secrets.delete(SAP_AICORE_SERVICE_KEY_SECRET);
    }

    return this.read();
  }

  async resolveLlmConfig(options?: { forEditor?: boolean; forTools?: boolean }): Promise<AmvLlmConfig | undefined> {
    const state = await this.read();

    const [openAiApiKey, aiCoreServiceKey] = await Promise.all([
      this.context.secrets.get(OPENAI_API_KEY_SECRET),
      this.context.secrets.get(SAP_AICORE_SERVICE_KEY_SECRET),
    ]);

    return resolveAgentLlmConfigFromState(
      state,
      {
        openAiApiKey,
        aiCoreServiceKey,
      },
      options,
    );
  }
}
