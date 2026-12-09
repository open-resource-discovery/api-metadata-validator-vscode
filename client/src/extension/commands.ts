import * as vscode from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";

import { LOG_PREFIX, PRODUCT_NAME } from "./constants";
import { getOpenSupportedUris, isOpenDocumentUri, isSupportedDoc } from "./documentState";
import { applyManyFixes, toVsRange } from "./fixes";
import { compileGlobs, shouldIncludeByCompiledGlobs } from "./globs";
import { getFileUriFromArg, getIssueFromArg, getRuleIdFromArg } from "./issueArgs";
import type { IssuesStore } from "../state/issuesStore";
import { buildReplacementPreservingQuotes } from "./fixText";

type RegisterCommandsParams = {
  client?: LanguageClient;
  store: IssuesStore;
  output: vscode.LogOutputChannel;
};

export function registerAmvCommands(
  context: vscode.ExtensionContext,
  { client, store, output }: RegisterCommandsParams,
) {
  context.subscriptions.push(
    vscode.commands.registerCommand("amv.validateActiveFile", async () => {
      const doc = vscode.window.activeTextEditor?.document;
      if (!doc || !client) return;

      await client.sendRequest("amv/validateUri", { uri: doc.uri.toString() });
    }),

    vscode.commands.registerCommand("amv.validateWorkspace", async () => {
      if (!client) return;

      const folders = vscode.workspace.workspaceFolders;
      if (!folders || folders.length === 0) {
        vscode.window.showWarningMessage(`${PRODUCT_NAME}: No workspace folder open.`);
        return;
      }

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `${PRODUCT_NAME}: Validating open files`,
          cancellable: false,
        },
        async () => {
          const cfg = vscode.workspace.getConfiguration("amv");
          const validateFiles = cfg.get<string[]>("validateFiles", [
            "**/*.{yaml,yml,json,jsonc,graphql,gql,graphqls,edmx}",
            "!**/node_modules/**",
            "!**/.amv-vscode-tmp-*",
          ]);

          const openUris = getOpenSupportedUris();
          if (openUris.length === 0) {
            vscode.window.showInformationMessage(`${PRODUCT_NAME}: No supported open files.`);
            return;
          }

          const compiled = compileGlobs(validateFiles);
          const uris = openUris.filter((u) => shouldIncludeByCompiledGlobs(u, compiled)).map((u) => u.toString());

          output.appendLine(`${LOG_PREFIX} Open-docs validation: ${uris.length} file(s)`);

          if (uris.length === 0) {
            vscode.window.showInformationMessage(`${PRODUCT_NAME}: No open files match the configured file filters.`);
            return;
          }

          await client?.sendRequest("amv/validateUris", { uris });
        },
      );
    }),

    vscode.commands.registerCommand("amv.revalidateActiveOrOpen", async () => {
      if (!client) return;

      const active = vscode.window.activeTextEditor?.document;
      if (active && isSupportedDoc(active)) {
        await client.sendRequest("amv/validateUri", { uri: active.uri.toString() });
        return;
      }

      const openUris = getOpenSupportedUris().map((u) => u.toString());
      if (openUris.length === 0) return;

      await client.sendRequest("amv/validateUris", { uris: openUris });
    }),

    vscode.commands.registerCommand("amv.issues.open", async (uriString: string, range: vscode.Range) => {
      const uri = vscode.Uri.parse(uriString);
      const editor = await vscode.window.showTextDocument(uri, { preview: true });
      editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
      editor.selection = new vscode.Selection(range.start, range.start);
    }),

    vscode.commands.registerCommand("amv.issues.focus", async () => {
      await vscode.commands.executeCommand("amvPlaygroundView.open", { preserveFocus: false });
    }),

    vscode.commands.registerCommand("amv.issue.open", async (arg: unknown) => {
      const issue = getIssueFromArg(arg);
      if (!issue) return;

      const uri = vscode.Uri.parse(issue.sourceUri);
      const range = toVsRange(issue.suggestion?.range ?? issue.range);

      const editor = await vscode.window.showTextDocument(uri, { preview: true });
      editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
      editor.selection = new vscode.Selection(range.start, range.start);
    }),

    vscode.commands.registerCommand("amv.issue.applyFix", async (arg: unknown) => {
      const issue = getIssueFromArg(arg);
      if (!issue?.suggestion?.replacementText) {
        vscode.window.showInformationMessage(`${PRODUCT_NAME}: No fix available for this issue.`);
        return;
      }

      const uri = vscode.Uri.parse(issue.sourceUri);
      const editRange = toVsRange(issue.suggestion.range ?? issue.range);
      const document = await vscode.workspace.openTextDocument(uri);
      const replacementText = buildReplacementPreservingQuotes(
        document.getText(editRange),
        issue.suggestion.replacementText,
      );

      const we = new vscode.WorkspaceEdit();
      we.replace(uri, editRange, replacementText);

      const ok = await vscode.workspace.applyEdit(we);
      if (!ok) {
        vscode.window.showWarningMessage(`${PRODUCT_NAME}: Could not apply fix.`);
        return;
      }

      const u = uri.toString();
      if (client && isOpenDocumentUri(u)) {
        await client.sendRequest("amv/validateUri", { uri: u });
      }
    }),

    vscode.commands.registerCommand("amv.file.applyAllFixes", async (arg: unknown) => {
      const fileUri = getFileUriFromArg(arg);
      if (!fileUri) return;

      const issues = store
        .getAllIssues()
        .filter((i) => isOpenDocumentUri(i.sourceUri))
        .filter((i) => i.sourceUri === fileUri && !!i.suggestion?.replacementText);

      await applyManyFixes(issues, client);
    }),

    vscode.commands.registerCommand("amv.rule.applyAllFixes", async (arg: unknown) => {
      const ruleId = getRuleIdFromArg(arg);
      if (!ruleId) return;

      const issues = store
        .getAllIssues()
        .filter((i) => isOpenDocumentUri(i.sourceUri))
        .filter((i) => i.code === ruleId && !!i.suggestion?.replacementText);

      await applyManyFixes(issues, client);
    }),

    vscode.commands.registerCommand("amv.workspace.applyAllFixes", async () => {
      const issues = store
        .getAllIssues()
        .filter((i) => isOpenDocumentUri(i.sourceUri))
        .filter((i) => !!i.suggestion?.replacementText);

      await applyManyFixes(issues, client);
    }),

    vscode.commands.registerCommand("amv.issue.copyMessage", async (arg: unknown) => {
      const issue = getIssueFromArg(arg);
      if (!issue) return;

      await vscode.env.clipboard.writeText(`[${issue.severity.toUpperCase()}] ${issue.code} ${issue.message}`);
      vscode.window.setStatusBarMessage(`${PRODUCT_NAME}: copied message`, 1500);
    }),

    vscode.commands.registerCommand("amv.issue.copyLocation", async (arg: unknown) => {
      const issue = getIssueFromArg(arg);
      if (!issue) return;

      const uri = vscode.Uri.parse(issue.sourceUri);
      const loc = `${uri.fsPath}:${issue.range.start.line + 1}:${issue.range.start.character + 1}`;

      await vscode.env.clipboard.writeText(loc);
      vscode.window.setStatusBarMessage(`${PRODUCT_NAME}: copied location`, 1500);
    }),

    vscode.commands.registerCommand("amv.issue.copyJson", async (arg: unknown) => {
      const issue = getIssueFromArg(arg);
      if (!issue) return;

      await vscode.env.clipboard.writeText(JSON.stringify(issue, null, 2));
      vscode.window.setStatusBarMessage(`${PRODUCT_NAME}: copied JSON`, 1500);
    }),

    vscode.commands.registerCommand("amv.issue.openDocs", async (arg: unknown) => {
      const issue = getIssueFromArg(arg);
      const url = issue?.documentationUrl;
      if (!url) {
        vscode.window.showInformationMessage(`${PRODUCT_NAME}: No documentation URL for this issue.`);
        return;
      }

      await vscode.env.openExternal(vscode.Uri.parse(url));
    }),
  );
}
