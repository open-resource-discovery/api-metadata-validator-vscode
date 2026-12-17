import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AgentValidateTextResult } from "../../../../shared/src/types";

export interface SamplingSupportInfo {
  supported: boolean;
  toolUseSupported: boolean;
}

export interface SamplingAssistResult {
  supported: boolean;
  model?: string | null;
  stopReason?: string | null;
  text?: string | null;
  error?: string | null;
}

type JsonRpcRequester = {
  request?: (req: unknown) => Promise<unknown>;
};

function getLowLevelRequester(server: McpServer): JsonRpcRequester | undefined {
  return (server as unknown as { server?: JsonRpcRequester }).server;
}

export async function getSamplingSupport(server: McpServer): Promise<SamplingSupportInfo> {
  try {
    const requester = getLowLevelRequester(server);
    const clientCaps = (requester as unknown as { _clientCapabilities?: unknown })?._clientCapabilities as
      { sampling?: { tools?: unknown } } | undefined;

    if (!clientCaps?.sampling) {
      return { supported: false, toolUseSupported: false };
    }

    return {
      supported: true,
      toolUseSupported: !!clientCaps.sampling.tools,
    };
  } catch {
    return { supported: false, toolUseSupported: false };
  }
}

function topFindingsText(result: AgentValidateTextResult, maxItems = 8): string {
  return result.findings
    .slice(0, maxItems)
    .map((finding, index) => {
      const pathText = Array.isArray(finding.path)
        ? finding.path.join(".")
        : typeof finding.path === "string"
          ? finding.path
          : "n/a";

      return [
        `${index + 1}. [${finding.severity}] ${finding.code}`,
        `   message: ${finding.message}`,
        `   path: ${pathText}`,
        finding.documentationUrl ? `   docs: ${finding.documentationUrl}` : undefined,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");
}

export function buildSamplingRepairPrompt(params: {
  ruleset: string;
  documentType?: string | null;
  validation: AgentValidateTextResult;
  filePath?: string | null;
}): string {
  return [
    "You are assisting with API Metadata Validator repair guidance.",
    "",
    "Constraints:",
    "- Do not claim that files were changed.",
    "- Do not invent validator output.",
    "- Focus on non-deterministic repair guidance only.",
    "- Prefer practical, minimal changes.",
    "",
    `Ruleset: ${params.ruleset}`,
    `Document type: ${params.documentType ?? "unknown"}`,
    `File path: ${params.filePath ?? "inline-text"}`,
    "",
    "Validation summary:",
    `- valid: ${params.validation.valid}`,
    `- errors: ${params.validation.summary.error}`,
    `- warnings: ${params.validation.summary.warn}`,
    `- info: ${params.validation.summary.info}`,
    "",
    "Top findings:",
    topFindingsText(params.validation),
    "",
    "Task:",
    "Provide a concise repair plan for the remaining findings.",
    "Return:",
    "1. A short diagnosis",
    "2. The 3-7 highest priority manual changes",
    "3. A brief caution section for risky assumptions",
  ].join("\n");
}

export async function requestSamplingRepairAssist(params: {
  server: McpServer;
  ruleset: string;
  documentType?: string | null;
  validation: AgentValidateTextResult;
  filePath?: string | null;
}): Promise<SamplingAssistResult> {
  const requester = getLowLevelRequester(params.server);
  if (!requester?.request) {
    return {
      supported: false,
      error: "Sampling is not available in this MCP host.",
    };
  }

  const support = await getSamplingSupport(params.server);
  if (!support.supported) {
    return {
      supported: false,
      error: "This MCP client does not declare sampling support.",
    };
  }

  const prompt = buildSamplingRepairPrompt({
    ruleset: params.ruleset,
    documentType: params.documentType ?? null,
    validation: params.validation,
    filePath: params.filePath ?? null,
  });

  try {
    const response = (await requester.request({
      method: "sampling/createMessage",
      params: {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: prompt,
            },
          },
        ],
        modelPreferences: {
          costPriority: 0.4,
          speedPriority: 0.6,
          intelligencePriority: 0.8,
        },
        systemPrompt:
          "You are an assistant for api-metadata-validator repair guidance. Stay grounded in the provided findings only.",
        maxTokens: 900,
      },
    })) as
      | {
          model?: string;
          stopReason?: string;
          content?: { type?: string; text?: string } | Array<{ type?: string; text?: string }>;
        }
      | undefined;

    const rawContent = response?.content;
    const text = Array.isArray(rawContent)
      ? rawContent
          .filter((part) => part?.type === "text" && typeof part?.text === "string")
          .map((part) => part.text)
          .join("\n\n")
      : rawContent?.type === "text"
        ? (rawContent.text ?? "")
        : "";

    return {
      supported: true,
      model: response?.model ?? null,
      stopReason: response?.stopReason ?? null,
      text: text || null,
    };
  } catch (error) {
    return {
      supported: true,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
