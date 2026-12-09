import { getRulesetMetadataForAgent } from "../core/rulesetMetadataCore";
import { getSupportedDocumentTypes } from "../mcp/mcpCatalog";

const MCP_SERVER_NAME = "api-metadata-validator";
const MCP_RESOURCE_SCHEME = `${MCP_SERVER_NAME}://`;
const APPLY_FIXES_TOOL = "apply_api_metadata_validator_fixes";
const REPAIR_PROMPT = "api_metadata_validator_repair_loop";
const GENERATE_ORD_PROMPT = "api_metadata_validator_generate_ord";

export interface AmvResourceConfig {
  workspaceRoot: string;
  pkgName: string;
  defaultRuleset: string;
  aiEnabled: boolean;
  provider?: string;
  model?: string;
  roots?: Array<{
    uri: string;
    name?: string | null;
    fsPath?: string | null;
  }>;
}

export function stringifyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function buildAmvOverviewMarkdown(params: { defaultRuleset: string }): string {
  return [
    "# API Metadata Validator MCP Resources",
    "",
    "This server exposes read-only API Metadata Validator reference context in addition to tools and prompts.",
    "",
    `Default ruleset: \`${params.defaultRuleset}\``,
    "",
    "## Main tools",
    "- `validate_api_metadata`",
    "- `get_ruleset_metadata`",
    `- \`${APPLY_FIXES_TOOL}\``,
    "",
    "## Main prompts",
    `- \`${REPAIR_PROMPT}\``,
    `- \`${GENERATE_ORD_PROMPT}\``,
    "",
    "## Main resources",
    `- \`${MCP_RESOURCE_SCHEME}overview\``,
    `- \`${MCP_RESOURCE_SCHEME}config/current\``,
    `- \`${MCP_RESOURCE_SCHEME}session/current\``,
    `- \`${MCP_RESOURCE_SCHEME}session/history\``,
    `- \`${MCP_RESOURCE_SCHEME}runtime/status\``,
    `- \`${MCP_RESOURCE_SCHEME}runtime/diagnostics\``,
    `- \`${MCP_RESOURCE_SCHEME}rulesets/index\``,
    `- \`${MCP_RESOURCE_SCHEME}document-types/index\``,
    `- \`${MCP_RESOURCE_SCHEME}workflows/repair-loop\``,
    `- \`${MCP_RESOURCE_SCHEME}workflows/generate-ord\``,
    `- \`${MCP_RESOURCE_SCHEME}workflows/sampling-repair-assist\``,
    `- \`${MCP_RESOURCE_SCHEME}workflows/elicitation-repair-context\``,
    `- \`${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/summary\``,
    `- \`${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/document-types/{documentType}\``,
    "",
    "## Recommended flow",
    "1. Read the overview or a workflow resource.",
    "2. Read a ruleset summary resource for the active ruleset and document type.",
    "3. Use tools for validation and deterministic fixes.",
  ].join("\n");
}

export function buildAmvRepairWorkflowMarkdown(params: { defaultRuleset: string }): string {
  return [
    "# API Metadata Validator Repair Workflow",
    "",
    `Default ruleset: \`${params.defaultRuleset}\``,
    "",
    "Recommended sequence:",
    `1. Read \`${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/document-types/{documentType}\`.`,
    "2. Call `validate_api_metadata`.",
    `3. If deterministic suggestions are available, call \`${APPLY_FIXES_TOOL}\`.`,
    "4. Re-run `validate_api_metadata` until `summary.error` is `0` or no deterministic fix remains.",
    "",
    "Stop condition:",
    "- success only when `summary.error === 0`",
    "- otherwise report remaining non-fixable findings clearly",
  ].join("\n");
}

export function buildAmvGenerateOrdWorkflowMarkdown(params: { defaultRuleset: string }): string {
  return [
    "# API Metadata Validator ORD Generation Workflow",
    "",
    `Default ruleset: \`${params.defaultRuleset}\``,
    "",
    "Recommended sequence:",
    `1. Read \`${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/document-types/ordDocument\`.`,
    "2. Generate or update the ORD document.",
    "3. Call `validate_api_metadata`.",
    `4. If deterministic suggestions are available, call \`${APPLY_FIXES_TOOL}\`.`,
    "5. Re-run validation until `summary.error` is `0`.",
    "",
    "Focus areas:",
    "- ordId / namespace modeling",
    "- package / product structure",
    "- schema compliance",
  ].join("\n");
}

export function buildAmvCurrentConfigJson(params: AmvResourceConfig) {
  return {
    serverName: MCP_SERVER_NAME,
    workspaceRoot: params.workspaceRoot,
    packageName: params.pkgName,
    defaultRuleset: params.defaultRuleset,
    ai: {
      enabled: params.aiEnabled,
      provider: params.provider ?? null,
      model: params.model ?? null,
    },
    roots: params.roots ?? [],
    tools: ["validate_api_metadata", "get_ruleset_metadata", APPLY_FIXES_TOOL],
    prompts: [REPAIR_PROMPT, GENERATE_ORD_PROMPT],
    resources: [
      `${MCP_RESOURCE_SCHEME}overview`,
      `${MCP_RESOURCE_SCHEME}config/current`,
      `${MCP_RESOURCE_SCHEME}session/current`,
      `${MCP_RESOURCE_SCHEME}session/history`,
      `${MCP_RESOURCE_SCHEME}rulesets/index`,
      `${MCP_RESOURCE_SCHEME}document-types/index`,
      `${MCP_RESOURCE_SCHEME}workflows/repair-loop`,
      `${MCP_RESOURCE_SCHEME}workflows/generate-ord`,
      `${MCP_RESOURCE_SCHEME}workflows/sampling-repair-assist`,
      `${MCP_RESOURCE_SCHEME}workflows/elicitation-repair-context`,
      `${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/summary`,
      `${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/document-types/{documentType}`,
    ],
  };
}

export async function buildAmvRulesetSummaryJson(params: {
  workspaceRoot: string;
  pkgName: string;
  ruleset: string;
  documentType?: string | null;
  maxRules?: number;
}) {
  const output = await getRulesetMetadataForAgent({
    workspaceRoot: params.workspaceRoot,
    pkgName: params.pkgName,
    ruleset: params.ruleset,
    documentType: params.documentType ?? null,
    maxRules: params.maxRules ?? 25,
  });

  return {
    ruleset: output.ruleset,
    rulesetUrl: output.rulesetUrl ?? null,
    totalRules: output.totalRules,
    returnedRules: output.returnedRules,
    counts: output.counts,
    filters: output.filters,
    previewRules: output.rules.map((rule) => ({
      code: rule.code,
      severity: rule.severity,
      description: rule.description,
      remedy: rule.remedy,
      documentationUrl: rule.documentationUrl ?? null,
      formats: rule.formats ?? [],
    })),
  };
}

export function buildAmvRulesetCatalogJson(params: { defaultRuleset: string; rulesets: string[] }) {
  return {
    defaultRuleset: params.defaultRuleset,
    totalRulesets: params.rulesets.length,
    rulesets: params.rulesets,
  };
}

export function buildAmvDocumentTypeCatalogJson() {
  const documentTypes = getSupportedDocumentTypes();

  return {
    totalDocumentTypes: documentTypes.length,
    documentTypes,
  };
}

export function buildAmvSamplingRepairWorkflowMarkdown(params: { defaultRuleset: string }): string {
  return [
    "# API Metadata Validator Sampling Repair Assist",
    "",
    `Default ruleset: \`${params.defaultRuleset}\``,
    "",
    "Purpose:",
    "- Use deterministic AMV tools first.",
    "- Use sampling only for non-deterministic repair guidance when AMV suggestions are unavailable.",
    "",
    "Recommended sequence:",
    "1. Run `validate_api_metadata`.",
    "2. Apply deterministic suggestions with `apply_api_metadata_validator_fixes` if available.",
    "3. If findings remain and no deterministic fix exists, call `suggest_api_metadata_repair`.",
    "4. Review the returned repair guidance before making manual changes.",
    "",
    "Important:",
    "- Sampling is assistive only.",
    "- It must not be treated as proof that the file was fixed.",
    "- Final correctness is always decided by `validate_api_metadata`.",
  ].join("\n");
}

export function buildAmvElicitationRepairWorkflowMarkdown(params: { defaultRuleset: string }): string {
  return [
    "# API Metadata Validator Elicitation Repair Context",
    "",
    `Default ruleset: \`${params.defaultRuleset}\``,
    "",
    "Purpose:",
    "- Ask the user for missing non-sensitive repair context when deterministic fixes and normal validation are not enough.",
    "",
    "Recommended sequence:",
    "1. Run `validate_api_metadata`.",
    "2. Apply deterministic fixes with `apply_api_metadata_validator_fixes` if available.",
    "3. If unresolved findings remain and key modeling context is missing, call `collect_api_metadata_repair_context`.",
    "4. Use the returned context to continue manual or agent-guided repair.",
    "",
    "Important:",
    "- Elicitation must not be used for secrets.",
    "- Final correctness must still be verified with `validate_api_metadata`.",
  ].join("\n");
}
