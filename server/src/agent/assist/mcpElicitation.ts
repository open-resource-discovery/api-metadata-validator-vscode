import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AgentValidateTextResult } from "../../../../shared/src/types";

export interface ElicitationSupportInfo {
  supported: boolean;
  modes: {
    form: boolean;
    url: boolean;
  };
}

export interface ElicitationAssistResult {
  supported: boolean;
  action?: "accept" | "decline" | "cancel" | null;
  content?: Record<string, string | number | boolean | string[]> | null;
  error?: string | null;
}

type JsonRpcRequester = {
  request?: (req: unknown) => Promise<unknown>;
};

function getLowLevelRequester(server: McpServer): JsonRpcRequester | undefined {
  return (server as unknown as { server?: JsonRpcRequester }).server;
}

export async function getElicitationSupport(server: McpServer): Promise<ElicitationSupportInfo> {
  try {
    const requester = getLowLevelRequester(server);
    const clientCaps = (requester as unknown as { _clientCapabilities?: unknown })?._clientCapabilities as
      { elicitation?: { form?: unknown; url?: unknown } } | undefined;

    if (!clientCaps?.elicitation) {
      return {
        supported: false,
        modes: { form: false, url: false },
      };
    }

    const hasKeys = Object.keys(clientCaps.elicitation).length > 0;

    return {
      supported: true,
      modes: {
        form: hasKeys ? !!clientCaps.elicitation.form : true,
        url: !!clientCaps.elicitation.url,
      },
    };
  } catch {
    return {
      supported: false,
      modes: { form: false, url: false },
    };
  }
}

function topMissingContextCandidates(validation: AgentValidateTextResult): string[] {
  const codes = new Set(validation.findings.map((finding) => finding.code));

  const suggestions: string[] = [];

  if (codes.has("sap-ord-namespace-registry") || codes.has("sap-ord-schema") || codes.has("sap-ord-major-version")) {
    suggestions.push("namespace");
    suggestions.push("packageName");
    suggestions.push("productName");
  }

  if (codes.has("sap-ord-description-unique") || codes.has("sap-ord-title-chars")) {
    suggestions.push("descriptionStyle");
  }

  return Array.from(new Set(suggestions));
}

export async function requestRepairContextElicitation(params: {
  server: McpServer;
  validation: AgentValidateTextResult;
  ruleset: string;
  documentType?: string | null;
  filePath?: string | null;
}): Promise<ElicitationAssistResult> {
  const requester = getLowLevelRequester(params.server);
  if (!requester?.request) {
    return {
      supported: false,
      error: "Elicitation is not available in this MCP host.",
    };
  }

  const support = await getElicitationSupport(params.server);
  if (!support.supported || !support.modes.form) {
    return {
      supported: false,
      error: "This MCP client does not declare form elicitation support.",
    };
  }

  const requestedFields = topMissingContextCandidates(params.validation);
  if (requestedFields.length === 0) {
    return {
      supported: true,
      action: "cancel",
      content: {},
    };
  }

  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  if (requestedFields.includes("namespace")) {
    properties.namespace = {
      type: "string",
      title: "Namespace",
      description: "Preferred registered namespace to use for ordId and related references.",
      minLength: 3,
    };
    required.push("namespace");
  }

  if (requestedFields.includes("packageName")) {
    properties.packageName = {
      type: "string",
      title: "Package name",
      description: "Preferred package identifier fragment.",
      minLength: 2,
    };
  }

  if (requestedFields.includes("productName")) {
    properties.productName = {
      type: "string",
      title: "Product name",
      description: "Preferred product name or product ordId fragment.",
      minLength: 2,
    };
  }

  if (requestedFields.includes("descriptionStyle")) {
    properties.descriptionStyle = {
      type: "string",
      title: "Description style",
      description: "Short guidance for how descriptions/titles should be phrased.",
      minLength: 2,
    };
  }

  try {
    const response = (await requester.request({
      method: "elicitation/create",
      params: {
        mode: "form",
        message: [
          "API Metadata Validator needs a bit more context before suggesting manual repair guidance.",
          `Ruleset: ${params.ruleset}`,
          `Document type: ${params.documentType ?? "unknown"}`,
          `File: ${params.filePath ?? "inline-text"}`,
        ].join("\n"),
        requestedSchema: {
          type: "object",
          properties,
          required,
        },
      },
    })) as
      | {
          action?: "accept" | "decline" | "cancel";
          content?: Record<string, string | number | boolean | string[]>;
        }
      | undefined;

    return {
      supported: true,
      action: response?.action ?? null,
      content: response?.content ?? null,
    };
  } catch (error) {
    return {
      supported: true,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
