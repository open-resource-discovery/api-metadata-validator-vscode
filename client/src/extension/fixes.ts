import * as vscode from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { buildReplacementPreservingQuotes } from "./fixText";
import { PRODUCT_NAME } from "./constants";
import { isOpenDocumentUri } from "./documentState";
import type { UiIssue } from "../state/issuesStore";

type RangeLike = {
  start: { line: number; character: number };
  end: { line: number; character: number };
};

export function toVsRange(r: RangeLike): vscode.Range {
  return new vscode.Range(
    new vscode.Position(r.start.line, r.start.character),
    new vscode.Position(r.end.line, r.end.character),
  );
}

export async function applyManyFixes(issues: UiIssue[], client?: LanguageClient) {
  const fixable = issues.filter((i) => isOpenDocumentUri(i.sourceUri)).filter((i) => !!i.suggestion?.replacementText);

  if (fixable.length === 0) {
    vscode.window.showInformationMessage(`${PRODUCT_NAME}: No fixable issues found.`);
    return;
  }

  // group by file, apply bottom-to-top per file to reduce range shift risk
  const byFile = new Map<string, UiIssue[]>();
  for (const i of fixable) {
    const arr = byFile.get(i.sourceUri) ?? [];
    arr.push(i);
    byFile.set(i.sourceUri, arr);
  }

  const edit = new vscode.WorkspaceEdit();
  const touchedUris: string[] = [];

  for (const [fileUri, list] of byFile.entries()) {
    touchedUris.push(fileUri);

    list.sort((a, b) => {
      const ar = a.suggestion?.range ?? a.range;
      const br = b.suggestion?.range ?? b.range;
      if (ar.start.line !== br.start.line) return br.start.line - ar.start.line;
      return br.start.character - ar.start.character;
    });

    const uri = vscode.Uri.parse(fileUri);

    const document = await vscode.workspace.openTextDocument(uri);

    for (const i of list) {
      const rr = i.suggestion!.range ?? i.range;
      const vsRange = toVsRange(rr);
      const replacementText = buildReplacementPreservingQuotes(
        document.getText(vsRange),
        i.suggestion!.replacementText,
      );

      edit.replace(uri, vsRange, replacementText);
    }
  }

  const ok = await vscode.workspace.applyEdit(edit);
  if (!ok) {
    vscode.window.showWarningMessage(`${PRODUCT_NAME}: Could not apply all fixes.`);
    return;
  }

  const openTouched = touchedUris.filter(isOpenDocumentUri);
  if (openTouched.length > 0) {
    await client?.sendRequest("amv/validateUris", { uris: openTouched });
  }
}
