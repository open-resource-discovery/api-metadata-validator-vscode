import * as vscode from "vscode";

import { isSupportedAmvDocument } from "../documentSupport";

export function isSupportedDoc(doc: vscode.TextDocument): boolean {
  if (doc.uri.scheme !== "file") return false;

  return isSupportedAmvDocument({
    fsPath: doc.uri.fsPath,
    text: doc.getText(),
  });
}

export function isOpenDocumentUri(uriString: string): boolean {
  return vscode.workspace.textDocuments.some((d) => d.uri.toString() === uriString);
}

export function getOpenSupportedUris(): vscode.Uri[] {
  return vscode.workspace.textDocuments.filter(isSupportedDoc).map((d) => d.uri);
}
