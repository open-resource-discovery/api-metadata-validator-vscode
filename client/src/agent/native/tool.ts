import * as vscode from "vscode";
import { LanguageClient } from "vscode-languageclient/node";

import type { AgentValidateTextResult } from "../../../../shared/src/types";
import { AgentSettingsStore } from "../config/config";
import { createAgentValidateTextRequest, type ValidateApiMetadataRequestInput } from "./validate";
import { buildToolPayload } from "./toolPayload";

const TOOL_NAME = "validate_api_metadata";

class ValidateApiMetadataTool implements vscode.LanguageModelTool<ValidateApiMetadataRequestInput> {
  constructor(
    private readonly validateApiMetadata: (input: ValidateApiMetadataRequestInput) => Promise<AgentValidateTextResult>,
  ) {}

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<ValidateApiMetadataRequestInput>,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    const target = options.input.filePath?.trim() || "the active editor document";

    return {
      invocationMessage: "Validating API metadata with API Metadata Validator",
      confirmationMessages: {
        title: "Validate API metadata with API Metadata Validator",
        message: new vscode.MarkdownString(
          `Validate API metadata for \`${target}\` using the configured API Metadata Validator ruleset?`,
        ),
      },
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ValidateApiMetadataRequestInput>,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const result = await this.validateApiMetadata(options.input);
    const payload = buildToolPayload(result);

    return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(payload, null, 2))]);
  }
}

export function registerAgentValidationTool(
  context: vscode.ExtensionContext,
  deps: {
    client: LanguageClient;
    settingsStore: AgentSettingsStore;
    output: vscode.LogOutputChannel;
  },
): vscode.Disposable {
  const validateApiMetadata = createAgentValidateTextRequest(deps);

  return vscode.lm.registerTool(TOOL_NAME, new ValidateApiMetadataTool(validateApiMetadata));
}
