import * as vscode from "vscode";

import { PRODUCT_NAME, STATUS_LABEL } from "./constants";
import { isSupportedAmvDocument } from "../documentSupport";
import type { IssuesStore, UiIssue } from "../state/issuesStore";
import { readUiPlacementSettings } from "./uiPlacement";

type StatusIssueCounts = {
  error: number;
  warn: number;
  info: number;
  total: number;
};

function countStatusIssues(issues: UiIssue[]): StatusIssueCounts {
  const out: StatusIssueCounts = { error: 0, warn: 0, info: 0, total: 0 };

  for (const issue of issues) {
    out.total++;
    if (issue.severity === "error") out.error++;
    else if (issue.severity === "warn") out.warn++;
    else out.info++;
  }

  return out;
}

export function updateAmvStatusBar(item: vscode.StatusBarItem, store: IssuesStore) {
  const doc = vscode.window.activeTextEditor?.document;

  if (!doc || doc.uri.scheme !== "file") {
    item.hide();
    return;
  }

  if (!readUiPlacementSettings().showStatusBarEntry) {
    item.hide();
    return;
  }

  const uri = doc.uri.toString();
  const fileLabel = vscode.workspace.asRelativePath(doc.uri, false);
  const configuredPolicy = vscode.workspace.getConfiguration("amv").get<string>("rulesetFile") || "sap:core:v1";

  const supported = isSupportedAmvDocument({
    fsPath: doc.uri.fsPath,
    text: doc.getText(),
  });

  item.command = "amv.issues.focus";

  if (!supported) {
    item.text = `$(circle-slash) ${STATUS_LABEL} Unsupported`;
    item.tooltip = `${PRODUCT_NAME}\n${fileLabel}\nUnsupported or irrelevant file.`;
    item.show();
    return;
  }

  const issues = store.getIssuesForRoot(uri);
  const validatorMissing = issues.find((issue) => issue.code === "amv-validator-not-found");

  if (validatorMissing) {
    item.text = `$(warning) ${STATUS_LABEL} Missing`;
    item.tooltip = `${PRODUCT_NAME}\n${fileLabel}\n${validatorMissing.message}`;
    item.show();
    return;
  }

  const meta = store.getMeta(uri);

  if (!meta) {
    item.text = `$(clock) ${STATUS_LABEL} Pending`;
    item.tooltip = `${PRODUCT_NAME}\n${fileLabel}\nPolicy: ${configuredPolicy}\nWaiting for validation result.`;
    item.show();
    return;
  }

  const counts = countStatusIssues(issues);
  const policy = meta.policyLevel ?? configuredPolicy;

  if (counts.total === 0) {
    item.text = `$(check) ${STATUS_LABEL} Valid`;
    item.tooltip = `${PRODUCT_NAME}\n${fileLabel}\nPolicy: ${policy}\nNo findings.`;
    item.show();
    return;
  }

  if (counts.error > 0) {
    item.text = `$(error) ${STATUS_LABEL} ${counts.error}E ${counts.warn}W`;
  } else if (counts.warn > 0) {
    item.text = `$(warning) ${STATUS_LABEL} ${counts.warn}W`;
  } else {
    item.text = `$(info) ${STATUS_LABEL} Info`;
  }

  item.tooltip = `${PRODUCT_NAME}\n${fileLabel}\nPolicy: ${policy}\nErrors: ${counts.error}, Warnings: ${counts.warn}, Info: ${counts.info}`;

  item.show();
}
