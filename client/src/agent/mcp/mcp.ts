import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";

import { LOG_PREFIX } from "../../extension/constants";
import { AgentSettingsStore } from "../config/config";
import {
  MCP_EXTERNAL_SERVER_NAME,
  MCP_PROVIDER_ID,
  MCP_SERVER_LABEL,
  buildBaseEnv,
  buildExternalConfigJson,
  buildMcpSetupHelpText,
  buildMcpVersion,
  getExternalConfigFileHint,
  type ExternalMcpTarget,
} from "./mcpConfig";

function getConfiguredRuleset(): string {
  const configured = vscode.workspace.getConfiguration("amv").get<string>("rulesetFile", "").trim();
  return configured || "sap:core:v1";
}

async function buildResolvedEnv(
  store: AgentSettingsStore,
  workspaceRoot?: string,
): Promise<Record<string, string | number>> {
  const state = await store.read();
  const env = buildBaseEnv(state, workspaceRoot, getConfiguredRuleset());
  const llmConfig = await store.resolveLlmConfig({ forTools: true });

  if (!llmConfig) {
    env.AMV_ENABLE_AI_RULES = "0";
    return env;
  }

  if (llmConfig.provider === "openai-compatible") {
    env.AMV_OPENAI_API_KEY = llmConfig.openAiApiKey ?? "";
    env.AMV_OPENAI_BASE_URL = llmConfig.openAiBaseUrl ?? "";
  } else {
    env.AMV_AICORE_SERVICE_KEY = llmConfig.aiCoreServiceKey ?? "";
    env.AMV_AICORE_RESOURCE_GROUP = llmConfig.aiCoreResourceGroup ?? "";
    env.AMV_AICORE_API_VERSION = llmConfig.aiCoreApiVersion ?? "";
  }

  return env;
}

function isMcpStdioServerDefinition(server: vscode.McpServerDefinition): server is vscode.McpStdioServerDefinition {
  return "command" in server && "args" in server && "env" in server;
}

export async function ensureAmvMcpLauncher(context: vscode.ExtensionContext): Promise<string> {
  const dir = path.join(context.globalStorageUri.fsPath, "mcp");
  await fs.mkdir(dir, { recursive: true });

  const launcherPath = path.join(dir, "amv-mcp-launcher.cjs");
  const entryPath = path.join(context.extensionPath, "dist", "server", "agent", "mcpServer.js");

  const extensionVersion = String(context.extension.packageJSON.version ?? "0.0.0");

  const contents = `#!/usr/bin/env node
process.env.AMV_EXTENSION_VERSION = ${JSON.stringify(extensionVersion)};
require(${JSON.stringify(entryPath)});
`;

  await fs.writeFile(launcherPath, contents, "utf8");

  if (process.platform !== "win32") {
    try {
      await fs.chmod(launcherPath, 0o755);
    } catch {
      // ignore chmod failures
    }
  }

  return launcherPath;
}

export async function registerAmvMcpIntegration(
  context: vscode.ExtensionContext,
  deps: {
    settingsStore: AgentSettingsStore;
    output: vscode.LogOutputChannel;
  },
): Promise<vscode.Disposable[]> {
  const { settingsStore, output } = deps;
  const launcherPath = await ensureAmvMcpLauncher(context);
  const extensionVersion = String(context.extension.packageJSON.version ?? "0.0.0");

  output.appendLine(`${LOG_PREFIX} MCP launcher ready at ${launcherPath}`);

  const didChangeEmitter = new vscode.EventEmitter<void>();

  const providerDisposable =
    typeof vscode.lm.registerMcpServerDefinitionProvider === "function"
      ? vscode.lm.registerMcpServerDefinitionProvider(MCP_PROVIDER_ID, {
          onDidChangeMcpServerDefinitions: didChangeEmitter.event,
          provideMcpServerDefinitions: async () => {
            const expose = vscode.workspace.getConfiguration("amv").get<boolean>("agent.exposeMcpToVsCode", false);
            if (!expose) {
              return [];
            }

            const state = await settingsStore.read();
            const workspaceUri = vscode.workspace.workspaceFolders?.[0]?.uri;
            const workspaceRoot = workspaceUri?.fsPath;

            const server = new vscode.McpStdioServerDefinition(
              MCP_SERVER_LABEL,
              process.execPath,
              [launcherPath],
              buildBaseEnv(state, workspaceRoot, getConfiguredRuleset()),
              buildMcpVersion(state, extensionVersion),
            );
            server.cwd = workspaceUri;

            return [server];
          },
          resolveMcpServerDefinition: async (server) => {
            const expose = vscode.workspace.getConfiguration("amv").get<boolean>("agent.exposeMcpToVsCode", false);
            if (!expose) {
              return undefined;
            }

            if (!isMcpStdioServerDefinition(server)) {
              return undefined;
            }

            const state = await settingsStore.read();
            const workspaceUri = vscode.workspace.workspaceFolders?.[0]?.uri;
            const workspaceRoot = workspaceUri?.fsPath;
            const resolvedEnv = await buildResolvedEnv(settingsStore, workspaceRoot);

            server.env = {
              ...resolvedEnv,
              AMV_EXTENSION_VERSION: extensionVersion,
            };
            server.version = buildMcpVersion(state, extensionVersion);
            server.cwd = workspaceUri;

            return server;
          },
        })
      : new vscode.Disposable(() => undefined);

  async function copyExternalMcpConfig(target: ExternalMcpTarget): Promise<void> {
    const state = await settingsStore.read();
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const json = buildExternalConfigJson({
      launcherPath,
      workspaceRoot,
      state,
      target,
      defaultRuleset: getConfiguredRuleset(),
    });

    await vscode.env.clipboard.writeText(json);

    output.appendLine(`${LOG_PREFIX} Copied ${target} MCP config to clipboard`);

    const choice = await vscode.window.showInformationMessage(
      `API Metadata Validator MCP config for ${getExternalConfigFileHint(target)} copied to clipboard. Add it under server name "${MCP_EXTERNAL_SERVER_NAME}", then reload MCP servers or start a new session.`,
      "Show Setup Help",
      "Open Agent Settings",
    );

    if (choice === "Show Setup Help") {
      await vscode.commands.executeCommand("amv.agent.showMcpSetupHelp");
      return;
    }

    if (choice === "Open Agent Settings") {
      await vscode.commands.executeCommand("amv.agent.openSettings");
    }
  }

  const copyLegacyConfigDisposable = vscode.commands.registerCommand("amv.agent.copyMcpConfig", async () => {
    await copyExternalMcpConfig("cline");
  });

  const copyClineConfigDisposable = vscode.commands.registerCommand("amv.agent.copyClineMcpConfig", async () => {
    await copyExternalMcpConfig("cline");
  });

  const copyClaudeCodeConfigDisposable = vscode.commands.registerCommand(
    "amv.agent.copyClaudeCodeMcpConfig",
    async () => {
      await copyExternalMcpConfig("claude-code");
    },
  );

  const showMcpSetupHelpDisposable = vscode.commands.registerCommand("amv.agent.showMcpSetupHelp", async () => {
    const doc = await vscode.workspace.openTextDocument({
      language: "markdown",
      content: buildMcpSetupHelpText(),
    });

    await vscode.window.showTextDocument(doc, { preview: true });
  });

  return [
    didChangeEmitter,
    providerDisposable,
    copyLegacyConfigDisposable,
    copyClineConfigDisposable,
    copyClaudeCodeConfigDisposable,
    showMcpSetupHelpDisposable,
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("amv.agent")) {
        didChangeEmitter.fire();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      didChangeEmitter.fire();
    }),
  ];
}
