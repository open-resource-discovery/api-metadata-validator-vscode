import * as vscode from "vscode";
import { LanguageClient } from "vscode-languageclient/node";

import { createAmvLanguageClient } from "./extension/bootstrap";
import { registerAmvCommands } from "./extension/commands";
import { LOG_PREFIX, PRODUCT_NAME } from "./extension/constants";
import { FilterState } from "./state/filterState";
import { IssuesStore } from "./state/issuesStore";
import { AmvPlaygroundViewProvider } from "./playground/provider";
import { updateAmvStatusBar } from "./extension/statusBar";
import type { PublishFindingsPayload, RulesetMetadataPayload } from "../../shared/src/types";

import { AgentSettingsStore } from "./agent/config/config";
import { registerAgentSettingsOpenCommand } from "./agent/settings/settingsPanel";
import { registerAgentValidationTool } from "./agent/native/tool";
import { registerAmvMcpIntegration } from "./agent/mcp/mcp";
import { affectsUiPlacement, readUiPlacementSettings } from "./extension/uiPlacement";

let client: LanguageClient | undefined;

export async function activate(context: vscode.ExtensionContext) {
  const output = vscode.window.createOutputChannel(PRODUCT_NAME, { log: true });
  context.subscriptions.push(output);

  const agentSettingsStore = new AgentSettingsStore(context);

  const store = new IssuesStore();
  const filter = new FilterState(context.workspaceState);
  await filter.load();

  client = createAmvLanguageClient(context, output);

  client.onRequest("amv/getClassicLlmConfig", async () => {
    return (await agentSettingsStore.resolveLlmConfig({ forEditor: true })) ?? null;
  });

  client.onNotification("amv/publishFindings", (p: PublishFindingsPayload) => {
    const count = Array.isArray(p.findings) ? p.findings.length : 0;
    output.appendLine(`${LOG_PREFIX} publishFindings root=${p.rootUri} count=${count}`);

    if ((!p.findings || p.findings.length === 0) && p.meta === null) {
      store.deleteRoot(p.rootUri);
      return;
    }

    store.setRoot(p.rootUri, p.findings ?? [], p.meta ?? undefined);
  });

  await client.start();
  context.subscriptions.push(client);

  context.subscriptions.push(
    registerAgentValidationTool(context, {
      client,
      settingsStore: agentSettingsStore,
      output,
    }),
  );

  const fetchRulesetMetadata = async (params: {
    uri: string | null;
    ruleset: string;
  }): Promise<RulesetMetadataPayload | null> => {
    if (!client || !params.ruleset) return null;

    return await client.sendRequest("amv/getRulesetMetadata", {
      uri: params.uri,
      ruleset: params.ruleset,
    });
  };

  const rightPlaygroundProvider = new AmvPlaygroundViewProvider(
    context.extensionUri,
    store,
    filter,
    fetchRulesetMetadata,
    agentSettingsStore,
  );

  const leftPlaygroundProvider = new AmvPlaygroundViewProvider(
    context.extensionUri,
    store,
    filter,
    fetchRulesetMetadata,
    agentSettingsStore,
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("amvPlaygroundView", rightPlaygroundProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.window.registerWebviewViewProvider("amvSidebarPlaygroundView", leftPlaygroundProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );

  const statusItem = vscode.window.createStatusBarItem("amv.status", vscode.StatusBarAlignment.Right, 50);
  statusItem.name = `${PRODUCT_NAME} Status`;
  statusItem.command = "amv.issues.focus";
  statusItem.tooltip = `${PRODUCT_NAME} status for the active document`;
  context.subscriptions.push(statusItem);

  const refreshPlayground = () => {
    void rightPlaygroundProvider.refresh();
    void leftPlaygroundProvider.refresh();
  };

  const refreshStatus = () => updateAmvStatusBar(statusItem, store);

  const refreshUi = () => {
    refreshPlayground();
    refreshStatus();
  };

  refreshUi();

  context.subscriptions.push(
    store.onDidChange(refreshUi),
    filter.onDidChange(refreshPlayground),
    vscode.window.onDidChangeActiveTextEditor(refreshUi),
    vscode.workspace.onDidOpenTextDocument(refreshUi),
    vscode.workspace.onDidCloseTextDocument(refreshUi),
    vscode.workspace.onDidChangeTextDocument((e) => {
      const active = vscode.window.activeTextEditor?.document;
      if (active && active.uri.toString() === e.document.uri.toString()) refreshStatus();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("amv.rulesetFile")) refreshUi();
      if (affectsUiPlacement(e)) refreshUi();
    }),
  );

  context.subscriptions.push(
    registerAgentSettingsOpenCommand(async () => {
      const placement = readUiPlacementSettings();

      if (!placement.showActivityBarEntry && !placement.showSecondarySidebarEntry && !placement.showStatusBarEntry) {
        await vscode.commands.executeCommand(
          "workbench.action.openSettings",
          "@ext:open-resource-discovery.api-metadata-validator-vscode amv.ui",
        );
        return;
      }

      leftPlaygroundProvider.showAgentSettings();
      rightPlaygroundProvider.showAgentSettings();

      if (placement.showActivityBarEntry) {
        await vscode.commands.executeCommand("amvSidebarPlaygroundView.focus");
        return;
      }

      if (placement.showSecondarySidebarEntry) {
        await vscode.commands.executeCommand("amvPlaygroundView.focus");
        return;
      }
    }),
  );

  context.subscriptions.push(
    ...(await registerAmvMcpIntegration(context, {
      settingsStore: agentSettingsStore,
      output,
    })),
  );

  registerAmvCommands(context, {
    client,
    store,
    output,
  });
}

export async function deactivate() {
  await client?.stop();
}
