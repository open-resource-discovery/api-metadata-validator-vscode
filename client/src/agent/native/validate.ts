import * as path from "path";
import * as vscode from "vscode";
import { LanguageClient } from "vscode-languageclient/node";

import type { AgentValidateTextParams, AgentValidateTextResult } from "../../../../shared/src/types";
import { LOG_PREFIX } from "../../extension/constants";
import { AgentSettingsStore } from "../config/config";
import { clampMaxFindings } from "./input";

export interface ValidateApiMetadataRequestInput {
  filePath?: string;
  text?: string;
  languageId?: string;
  ruleset?: string;
  includeAiRules?: boolean;
  maxFindings?: number;
}

type ResolvedTarget = {
  uri: vscode.Uri | null;
  fsPath?: string;
  text: string;
  languageId?: string;
};

async function resolveTarget(input: ValidateApiMetadataRequestInput): Promise<ResolvedTarget> {
  const rawText = typeof input.text === "string" ? input.text : "";
  const filePath = typeof input.filePath === "string" ? input.filePath.trim() : "";

  if (rawText.length > 0) {
    if (filePath) {
      if (!path.isAbsolute(filePath)) {
        throw new Error("filePath must be an absolute path.");
      }

      const uri = vscode.Uri.file(filePath);
      const openDoc = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === uri.fsPath);

      return {
        uri,
        fsPath: uri.fsPath,
        text: rawText,
        languageId: input.languageId?.trim() || openDoc?.languageId,
      };
    }

    const active = vscode.window.activeTextEditor?.document;

    return {
      uri: active?.uri ?? null,
      fsPath: active?.uri.scheme === "file" ? active.uri.fsPath : undefined,
      text: rawText,
      languageId: input.languageId?.trim() || active?.languageId,
    };
  }

  if (filePath) {
    if (!path.isAbsolute(filePath)) {
      throw new Error("filePath must be an absolute path.");
    }

    const uri = vscode.Uri.file(filePath);
    const doc = await vscode.workspace.openTextDocument(uri);

    return {
      uri: doc.uri,
      fsPath: doc.uri.scheme === "file" ? doc.uri.fsPath : undefined,
      text: doc.getText(),
      languageId: doc.languageId,
    };
  }

  const active = vscode.window.activeTextEditor?.document;
  if (!active) {
    throw new Error(
      "No filePath or text was provided, and there is no active editor. Provide an absolute filePath or raw text.",
    );
  }

  return {
    uri: active.uri,
    fsPath: active.uri.scheme === "file" ? active.uri.fsPath : undefined,
    text: active.getText(),
    languageId: active.languageId,
  };
}

export function createAgentValidateTextRequest(deps: {
  client: LanguageClient;
  settingsStore: AgentSettingsStore;
  output: vscode.LogOutputChannel;
}) {
  const { client, settingsStore, output } = deps;

  return async function validateApiMetadata(input: ValidateApiMetadataRequestInput): Promise<AgentValidateTextResult> {
    const target = await resolveTarget(input);

    const llmConfig =
      input.includeAiRules === false ? undefined : await settingsStore.resolveLlmConfig({ forTools: true });

    const params: AgentValidateTextParams = {
      uri: target.uri?.toString() ?? null,
      documentFsPath: target.fsPath,
      documentText: target.text,
      languageId: input.languageId?.trim() || target.languageId,
      ruleset: input.ruleset?.trim() || undefined,
      llmConfig,
      maxProblems: clampMaxFindings(input.maxFindings),
    };

    output.appendLine(
      `${LOG_PREFIX} agent.validateText uri=${params.uri ?? "null"} ruleset=${params.ruleset ?? "auto"} ai=${
        llmConfig ? "on" : "off"
      }`,
    );

    return await client.sendRequest<AgentValidateTextResult>("amv/agent/validateText", params);
  };
}
