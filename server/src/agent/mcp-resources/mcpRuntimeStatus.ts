import type { McpRootInfo } from "../mcp/mcpRoots";
import { summarizePayloadLimits } from "../mcp/mcpPayloadLimits";

export interface RuntimeStatusInput {
  serverName: string;
  serverVersion: string;
  workspaceRoot: string;
  packageName: string;
  defaultRuleset: string;
  roots: McpRootInfo[];
  ai: {
    enabled: boolean;
    provider?: string;
    model?: string;
  };
  sampling: {
    supported: boolean;
    toolUseSupported: boolean;
  };
  elicitation: {
    supported: boolean;
    form: boolean;
    url: boolean;
  };
  session: {
    historyCount: number;
    latestKinds: string[];
  };
}

export function buildRuntimeStatusJson(input: RuntimeStatusInput) {
  return {
    serverName: input.serverName,
    serverVersion: input.serverVersion,
    workspaceRoot: input.workspaceRoot,
    packageName: input.packageName,
    defaultRuleset: input.defaultRuleset,
    ai: {
      enabled: input.ai.enabled,
      provider: input.ai.provider ?? null,
      model: input.ai.model ?? null,
    },
    clientCapabilities: {
      roots: {
        supported: input.roots.length > 0,
        count: input.roots.length,
      },
      sampling: {
        supported: input.sampling.supported,
        toolUseSupported: input.sampling.toolUseSupported,
      },
      elicitation: {
        supported: input.elicitation.supported,
        form: input.elicitation.form,
        url: input.elicitation.url,
      },
    },
    session: {
      historyCount: input.session.historyCount,
      latestKinds: input.session.latestKinds,
    },
    payloadLimits: summarizePayloadLimits(),
    health: {
      ready: true,
      mode: "operational",
    },
  };
}

export function buildRuntimeDiagnosticsMarkdown(input: RuntimeStatusInput): string {
  return [
    "# API Metadata Validator Runtime Diagnostics",
    "",
    `Server: \`${input.serverName}\``,
    `Version: \`${input.serverVersion}\``,
    `Workspace root: \`${input.workspaceRoot}\``,
    `Package: \`${input.packageName}\``,
    `Default ruleset: \`${input.defaultRuleset}\``,
    "",
    "## AI",
    `- enabled: \`${input.ai.enabled}\``,
    `- provider: \`${input.ai.provider ?? "null"}\``,
    `- model: \`${input.ai.model ?? "null"}\``,
    "",
    "## Client capabilities",
    `- roots count: \`${input.roots.length}\``,
    `- sampling supported: \`${input.sampling.supported}\``,
    `- elicitation supported: \`${input.elicitation.supported}\``,
    "",
    "## Session",
    `- history count: \`${input.session.historyCount}\``,
    `- latest kinds: \`${input.session.latestKinds.join(", ") || "none"}\``,
  ].join("\n");
}
