import * as fs from "node:fs/promises";
import * as path from "node:path";
import { URI } from "vscode-uri";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { completable } from "@modelcontextprotocol/sdk/server/completable.js";
import { z } from "zod";

import type { AgentLlmConfig, AgentValidateTextResult, ValidatorFinding } from "../../../../shared/src/types";
import { applyAmvSuggestionFixes } from "../core/fixEngine";
import { getRulesetMetadataForAgent } from "../core/rulesetMetadataCore";
import { validateAgentTextDirect } from "../core/validateAgentTextCore";

import { buildAmvGenerateOrdPrompt, buildAmvRepairLoopPrompt } from "../mcp-resources/mcpPrompts";
import { loadAgentCatalog } from "./mcpCatalog";

import {
  buildAmvCurrentConfigJson,
  buildAmvDocumentTypeCatalogJson,
  buildAmvGenerateOrdWorkflowMarkdown,
  buildAmvOverviewMarkdown,
  buildAmvRepairWorkflowMarkdown,
  buildAmvRulesetCatalogJson,
  buildAmvRulesetSummaryJson,
  buildAmvSamplingRepairWorkflowMarkdown,
  buildAmvElicitationRepairWorkflowMarkdown,
  stringifyJson,
} from "../mcp-resources/mcpResources";

import { chooseBestRoot, listClientRoots, serializeRoots } from "./mcpRoots";

import { getSamplingSupport, requestSamplingRepairAssist } from "../assist/mcpSampling";

import { getElicitationSupport, requestRepairContextElicitation } from "../assist/mcpElicitation";

import {
  buildCurrentSessionJson,
  buildSessionHistoryJson,
  buildSessionOverviewMarkdown,
} from "../mcp-resources/mcpSessionResources";
import { buildRuntimeDiagnosticsMarkdown, buildRuntimeStatusJson } from "../mcp-resources/mcpRuntimeStatus";

import {
  clearSessionState,
  getSessionState,
  getSessionSummary,
  recordElicitationSnapshot,
  recordFixSnapshot,
  recordSamplingSnapshot,
  recordValidationSnapshot,
} from "../mcp-resources/mcpSessionState";

import { MAX_FINDINGS_IN_OUTPUT, capArray, truncateText } from "./mcpPayloadLimits";

const MCP_SERVER_NAME = "api-metadata-validator";
const MCP_RESOURCE_SCHEME = `${MCP_SERVER_NAME}://`;

const serverVersion = readEnv("AMV_EXTENSION_VERSION") ?? "0.0.0";

type RelatedResourceLink = {
  uri: string;
  name: string;
  title: string;
  description: string | null;
  mimeType: string | null;
};

function buildRelatedResourceLink(params: {
  uri: string;
  name: string;
  title: string;
  description?: string | null;
  mimeType?: string | null;
}): RelatedResourceLink {
  return {
    uri: params.uri,
    name: params.name,
    title: params.title,
    description: params.description ?? null,
    mimeType: params.mimeType ?? null,
  };
}

function dedupeRelatedResources(resources: RelatedResourceLink[]): RelatedResourceLink[] {
  const seen = new Set<string>();
  const result: RelatedResourceLink[] = [];

  for (const resource of resources) {
    if (seen.has(resource.uri)) continue;
    seen.add(resource.uri);
    result.push(resource);
  }

  return result;
}

function toResourceLinkContent(resource: RelatedResourceLink) {
  return {
    type: "resource_link" as const,
    uri: resource.uri,
    name: resource.name,
    title: resource.title,
    description: resource.description ?? undefined,
    mimeType: resource.mimeType ?? undefined,
  };
}

function overviewResourceLink(): RelatedResourceLink {
  return buildRelatedResourceLink({
    uri: `${MCP_RESOURCE_SCHEME}overview`,
    name: "overview",
    title: `API Metadata Validator Overview (v${serverVersion})`,
    description: "Overview of API Metadata Validator tools, prompts, resources, and recommended flow.",
    mimeType: "text/markdown",
  });
}

function currentConfigResourceLink(): RelatedResourceLink {
  return buildRelatedResourceLink({
    uri: `${MCP_RESOURCE_SCHEME}config/current`,
    name: "config-current",
    title: `API Metadata Validator Current Config (v${serverVersion})`,
    description: "Current non-secret API Metadata Validator MCP configuration snapshot.",
    mimeType: "application/json",
  });
}

function rulesetCatalogResourceLink(): RelatedResourceLink {
  return buildRelatedResourceLink({
    uri: `${MCP_RESOURCE_SCHEME}rulesets/index`,
    name: "rulesets-index",
    title: `API Metadata Validator Ruleset Catalog (v${serverVersion})`,
    description: "Catalog of available API Metadata Validator rulesets.",
    mimeType: "application/json",
  });
}

function documentTypeCatalogResourceLink(): RelatedResourceLink {
  return buildRelatedResourceLink({
    uri: `${MCP_RESOURCE_SCHEME}document-types/index`,
    name: "document-types-index",
    title: `API Metadata Validator Document Type Catalog (v${serverVersion})`,
    description: "Catalog of supported API Metadata Validator document types.",
    mimeType: "application/json",
  });
}

function rulesetSummaryResourceLink(ruleset: string): RelatedResourceLink {
  return buildRelatedResourceLink({
    uri: `${MCP_RESOURCE_SCHEME}rulesets/${ruleset}/summary`,
    name: `ruleset-summary-${ruleset}`,
    title: `API Metadata Validator Ruleset Summary (${ruleset}) (v${serverVersion})`,
    description: `Ruleset summary resource for ${ruleset}.`,
    mimeType: "application/json",
  });
}

function rulesetDocumentTypeResourceLink(ruleset: string, documentType: string): RelatedResourceLink {
  return buildRelatedResourceLink({
    uri: `${MCP_RESOURCE_SCHEME}rulesets/${ruleset}/document-types/${documentType}`,
    name: `ruleset-document-type-${ruleset}-${documentType}`,
    title: `API Metadata Validator Ruleset (${ruleset}) for ${documentType} (v${serverVersion})`,
    description: `Ruleset preview for ${ruleset} filtered to document type ${documentType}.`,
    mimeType: "application/json",
  });
}

function repairWorkflowResourceLink(): RelatedResourceLink {
  return buildRelatedResourceLink({
    uri: `${MCP_RESOURCE_SCHEME}workflows/repair-loop`,
    name: "workflow-repair-loop",
    title: `API Metadata Validator Repair Workflow (v${serverVersion})`,
    description: "Recommended validate -> fix -> revalidate workflow.",
    mimeType: "text/markdown",
  });
}

function buildValidationRelatedResources(params: { ruleset?: string | null; invalid: boolean }): RelatedResourceLink[] {
  const resources: RelatedResourceLink[] = [overviewResourceLink(), currentConfigResourceLink()];

  if (params.ruleset) {
    resources.push(rulesetSummaryResourceLink(params.ruleset));
  }

  if (params.invalid) {
    resources.push(repairWorkflowResourceLink());
  }

  return dedupeRelatedResources(resources);
}

function buildRulesetMetadataRelatedResources(params: {
  ruleset: string;
  documentType?: string | null;
}): RelatedResourceLink[] {
  const resources: RelatedResourceLink[] = [
    overviewResourceLink(),
    rulesetCatalogResourceLink(),
    documentTypeCatalogResourceLink(),
    rulesetSummaryResourceLink(params.ruleset),
  ];

  if (params.documentType) {
    resources.push(rulesetDocumentTypeResourceLink(params.ruleset, params.documentType));
  }

  return dedupeRelatedResources(resources);
}

function buildApplyFixesRelatedResources(params: {
  ruleset?: string | null;
  stillInvalid: boolean;
}): RelatedResourceLink[] {
  const resources: RelatedResourceLink[] = [overviewResourceLink(), currentConfigResourceLink()];

  if (params.ruleset) {
    resources.push(rulesetSummaryResourceLink(params.ruleset));
  }

  if (params.stillInvalid) {
    resources.push(repairWorkflowResourceLink());
  }

  return dedupeRelatedResources(resources);
}

function buildSamplingAssistRelatedResources(params: {
  ruleset?: string | null;
  documentType?: string | null;
}): RelatedResourceLink[] {
  const resources: RelatedResourceLink[] = [
    overviewResourceLink(),
    currentConfigResourceLink(),
    repairWorkflowResourceLink(),
    buildRelatedResourceLink({
      uri: `${MCP_RESOURCE_SCHEME}workflows/sampling-repair-assist`,
      name: "workflow-sampling-repair-assist",
      title: `API Metadata Validator Sampling Repair Assist (v${serverVersion})`,
      description: "Workflow guidance for optional sampling-based repair assistance.",
      mimeType: "text/markdown",
    }),
  ];

  if (params.ruleset) {
    resources.push(rulesetSummaryResourceLink(params.ruleset));
  }

  if (params.ruleset && params.documentType) {
    resources.push(rulesetDocumentTypeResourceLink(params.ruleset, params.documentType));
  }

  return dedupeRelatedResources(resources);
}

function buildElicitationAssistRelatedResources(params: {
  ruleset?: string | null;
  documentType?: string | null;
}): RelatedResourceLink[] {
  const resources: RelatedResourceLink[] = [
    overviewResourceLink(),
    currentConfigResourceLink(),
    repairWorkflowResourceLink(),
    buildRelatedResourceLink({
      uri: `${MCP_RESOURCE_SCHEME}workflows/elicitation-repair-context`,
      name: "workflow-elicitation-repair-context",
      title: `API Metadata Validator Elicitation Repair Context (v${serverVersion})`,
      description: "Workflow guidance for collecting missing repair context from the user.",
      mimeType: "text/markdown",
    }),
  ];

  if (params.ruleset) {
    resources.push(rulesetSummaryResourceLink(params.ruleset));
  }

  if (params.ruleset && params.documentType) {
    resources.push(rulesetDocumentTypeResourceLink(params.ruleset, params.documentType));
  }

  return dedupeRelatedResources(resources);
}

function readEnv(name: string): string | undefined {
  const value = process.env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function readBoolEnv(name: string, fallback = false): boolean {
  const value = readEnv(name);
  if (!value) return fallback;

  switch (value.toLowerCase()) {
    case "1":
    case "true":
    case "yes":
    case "on":
      return true;
    case "0":
    case "false":
    case "no":
    case "off":
      return false;
    default:
      return fallback;
  }
}

function readNumberEnv(name: string): number | undefined {
  const value = readEnv(name);
  if (!value) return undefined;

  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

function normalizePathString(value: string): string {
  return path.normalize(value);
}

async function canonicalizeExistingPath(filePath: string): Promise<string> {
  try {
    return await fs.realpath(filePath);
  } catch {
    return normalizePathString(filePath);
  }
}

async function resolveCanonicalFilePath(filePath?: string, workspaceRoot?: string): Promise<string | undefined> {
  const raw = String(filePath ?? "").trim();
  if (!raw) return undefined;

  const baseRoot = String(workspaceRoot ?? "").trim() || readEnv("AMV_WORKSPACE_ROOT") || process.cwd();

  const absolutePath = path.isAbsolute(raw) ? raw : path.resolve(baseRoot, raw);
  return await canonicalizeExistingPath(absolutePath);
}

async function resolveCanonicalWorkspaceRoot(workspaceRoot?: string, filePath?: string): Promise<string> {
  const explicit = String(workspaceRoot ?? "").trim();
  if (explicit) {
    return await canonicalizeExistingPath(explicit);
  }

  const envRoot = readEnv("AMV_WORKSPACE_ROOT");
  if (envRoot) {
    return await canonicalizeExistingPath(envRoot);
  }

  const resolvedFilePath = await resolveCanonicalFilePath(filePath);
  if (resolvedFilePath) {
    return path.dirname(resolvedFilePath);
  }

  const cwd = process.cwd();
  if (cwd?.trim()) {
    return await canonicalizeExistingPath(cwd);
  }

  throw new Error("No workspace root could be resolved for the API Metadata Validator MCP server.");
}

function resolveRuleset(ruleset?: string): string {
  const explicit = String(ruleset ?? "").trim();
  if (explicit) return explicit;

  const configured = readEnv("AMV_DEFAULT_RULESET");
  if (configured) return configured;

  return "sap:core:v1";
}

async function resolveWorkspaceContext(params: { server: McpServer; workspaceRoot?: string; filePath?: string }) {
  const requestedFilePath = await resolveCanonicalFilePath(params.filePath, params.workspaceRoot);
  const clientRoots = await listClientRoots(params.server);

  const bestRoot =
    chooseBestRoot({
      roots: clientRoots,
      requestedFilePath,
      envWorkspaceRoot: readEnv("AMV_WORKSPACE_ROOT"),
    }) ??
    params.workspaceRoot ??
    readEnv("AMV_WORKSPACE_ROOT") ??
    process.cwd();

  const resolvedWorkspaceRoot = await canonicalizeExistingPath(bestRoot);
  const resolvedFilePath = await resolveCanonicalFilePath(requestedFilePath, resolvedWorkspaceRoot);

  return {
    resolvedWorkspaceRoot,
    resolvedFilePath,
    clientRoots,
  };
}

function buildLlmConfigFromEnv(): AgentLlmConfig | undefined {
  if (!readBoolEnv("AMV_ENABLE_AI_RULES", false)) {
    return undefined;
  }

  const provider = readEnv("AMV_AGENT_PROVIDER");
  const model = readEnv("AMV_AGENT_MODEL");

  if (!provider || !model) {
    return undefined;
  }

  const temperature = readNumberEnv("AMV_AGENT_TEMPERATURE");
  const requestsPerMinute = readNumberEnv("AMV_AGENT_RPM");
  const rateLimit =
    typeof requestsPerMinute === "number" && requestsPerMinute > 0 ? { requestsPerMinute, autoRetry: true } : undefined;

  if (provider === "openai-compatible") {
    const openAiApiKey = readEnv("AMV_OPENAI_API_KEY");
    const openAiBaseUrl = readEnv("AMV_OPENAI_BASE_URL");

    if (!openAiApiKey || !openAiBaseUrl) {
      return undefined;
    }

    return {
      provider: "openai-compatible",
      model,
      openAiApiKey,
      openAiBaseUrl,
      temperature,
      rateLimit,
    };
  }

  if (provider === "sap-ai-core") {
    const aiCoreServiceKey = readEnv("AMV_AICORE_SERVICE_KEY");
    const aiCoreResourceGroup = readEnv("AMV_AICORE_RESOURCE_GROUP");
    const aiCoreApiVersion = readEnv("AMV_AICORE_API_VERSION");

    if (!aiCoreServiceKey || !aiCoreResourceGroup || !aiCoreApiVersion) {
      return undefined;
    }

    return {
      provider: "sap-ai-core",
      model,
      aiCoreServiceKey,
      aiCoreResourceGroup,
      aiCoreApiVersion,
      temperature,
      rateLimit,
    };
  }

  return undefined;
}

function toToolFinding(finding: ValidatorFinding) {
  return {
    code: finding.code,
    severity: finding.severity,
    message: finding.message,
    path: finding.path ?? null,
    range: finding.range,
    documentationUrl: finding.documentationUrl ?? null,
    suggestion: finding.suggestion
      ? {
          title: finding.suggestion.title ?? null,
          replacementText: finding.suggestion.replacementText,
          range: finding.suggestion.range ?? finding.range,
        }
      : null,
  };
}

function toValidationPayload(
  result: AgentValidateTextResult,
  options?: {
    resolvedFilePath?: string | null;
    sourceFilePath?: string | null;
    resolvedWorkspaceRoot?: string | null;
    usedInlineText?: boolean;
    relatedResources?: RelatedResourceLink[];
  },
) {
  const relatedResources = dedupeRelatedResources(
    options?.relatedResources ??
      buildValidationRelatedResources({
        ruleset: result.rulesetResolved ?? null,
        invalid: !result.valid,
      }),
  );

  const findingsCap = capArray(result.findings.map(toToolFinding), MAX_FINDINGS_IN_OUTPUT);

  return {
    valid: result.valid,
    resolvedFilePath: options?.resolvedFilePath ?? null,
    sourceFilePath: options?.sourceFilePath ?? null,
    resolvedWorkspaceRoot: options?.resolvedWorkspaceRoot ?? null,
    usedInlineText: !!options?.usedInlineText,
    ruleset: result.rulesetResolved ?? null,
    aiEnabled: result.aiEnabled,
    summary: result.summary,
    message: result.message ?? null,
    nextStep: result.valid
      ? "Validation passed. No API Metadata Validator errors remain."
      : "Fix the reported findings and run validate_api_metadata again until summary.error is 0.",
    findings: findingsCap.items,
    findingsMeta: {
      originalCount: findingsCap.originalCount,
      returnedCount: findingsCap.items.length,
      truncated: findingsCap.truncated,
    },
    relatedResources,
  };
}

const rangeSchema = z.object({
  start: z.object({
    line: z.number().int().nonnegative(),
    character: z.number().int().nonnegative(),
  }),
  end: z.object({
    line: z.number().int().nonnegative(),
    character: z.number().int().nonnegative(),
  }),
});

const validationSummarySchema = {
  total: z.number().int().nonnegative(),
  error: z.number().int().nonnegative(),
  warn: z.number().int().nonnegative(),
  info: z.number().int().nonnegative(),
  hint: z.number().int().nonnegative(),
  fixable: z.number().int().nonnegative(),
};

const toolFindingSchema = z.object({
  code: z.string(),
  severity: z.enum(["error", "warn", "info", "hint"]),
  message: z.string(),
  path: z.union([z.string(), z.array(z.union([z.string(), z.number()])), z.null()]),
  range: rangeSchema,
  documentationUrl: z.string().nullable(),
  suggestion: z
    .object({
      title: z.string().nullable(),
      replacementText: z.string(),
      range: rangeSchema,
    })
    .nullable(),
});

const relatedResourceSchema = z.object({
  uri: z.string(),
  name: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  mimeType: z.string().nullable(),
});

const validateOutputSchema = {
  valid: z.boolean(),
  resolvedFilePath: z.string().nullable(),
  sourceFilePath: z.string().nullable(),
  resolvedWorkspaceRoot: z.string().nullable(),
  usedInlineText: z.boolean(),
  ruleset: z.string().nullable(),
  aiEnabled: z.boolean(),
  summary: z.object(validationSummarySchema),
  message: z.string().nullable(),
  nextStep: z.string(),
  findings: z.array(toolFindingSchema),
  findingsMeta: z.object({
    originalCount: z.number().int().nonnegative(),
    returnedCount: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  relatedResources: z.array(relatedResourceSchema),
};

const rulesetRuleSchema = z.object({
  code: z.string(),
  severity: z.enum(["error", "warn", "info", "hint"]),
  weight: z.number(),
  description: z.string().nullable(),
  remedy: z.string().nullable(),
  documentationUrl: z.string().nullable(),
  formats: z.array(z.string()).optional(),
});

const rulesetMetadataOutputSchema = {
  ruleset: z.string(),
  rulesetUrl: z.string().nullable(),
  totalRules: z.number().int().nonnegative(),
  returnedRules: z.number().int().nonnegative(),
  counts: z.object({
    error: z.number().int().nonnegative(),
    warning: z.number().int().nonnegative(),
    info: z.number().int().nonnegative(),
  }),
  filters: z.object({
    documentType: z.string().nullable(),
    query: z.string(),
    severities: z.array(z.enum(["error", "warning", "info"])),
    maxRules: z.number().int().positive(),
  }),
  rules: z.array(rulesetRuleSchema),
  relatedResources: z.array(relatedResourceSchema),
};

const appliedFixSchema = z.object({
  code: z.string(),
  message: z.string(),
  title: z.string().nullable().optional(),
  range: rangeSchema,
  replacementText: z.string(),
});

const skippedFixSchema = z.object({
  code: z.string(),
  message: z.string(),
  range: rangeSchema,
  reason: z.string(),
});

const applyFixesOutputSchema = {
  updatedText: z.string(),
  updatedTextMeta: z.object({
    originalLength: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  sourceFilePath: z.string().nullable(),
  resolvedFilePath: z.string().nullable(),
  resolvedWorkspaceRoot: z.string().nullable(),
  fileWritten: z.boolean(),
  appliedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  appliedFixes: z.array(appliedFixSchema),
  skippedFixes: z.array(skippedFixSchema),
  relatedResources: z.array(relatedResourceSchema),
  beforeValidation: z.object(validateOutputSchema),
  afterValidation: z.object(validateOutputSchema),
};

const samplingAssistOutputSchema = {
  supported: z.boolean(),
  ruleset: z.string().nullable(),
  documentType: z.string().nullable(),
  resolvedFilePath: z.string().nullable(),
  resolvedWorkspaceRoot: z.string().nullable(),
  validationSummary: z.object(validationSummarySchema),
  relatedResources: z.array(relatedResourceSchema),
  sampling: z.object({
    supported: z.boolean(),
    model: z.string().nullable(),
    stopReason: z.string().nullable(),
    text: z.string().nullable(),
    error: z.string().nullable(),
  }),
};

const elicitationAssistOutputSchema = {
  supported: z.boolean(),
  ruleset: z.string().nullable(),
  documentType: z.string().nullable(),
  resolvedFilePath: z.string().nullable(),
  resolvedWorkspaceRoot: z.string().nullable(),
  validationSummary: z.object(validationSummarySchema),
  relatedResources: z.array(relatedResourceSchema),
  elicitation: z.object({
    supported: z.boolean(),
    action: z.enum(["accept", "decline", "cancel"]).nullable(),
    content: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])).nullable(),
    error: z.string().nullable(),
  }),
};

function textResource(uri: URL, text: string, mimeType = "text/markdown") {
  return {
    contents: [
      {
        uri: uri.href,
        mimeType,
        text,
      },
    ],
  };
}

function jsonResource(uri: URL, value: unknown) {
  return {
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: stringifyJson(value),
      },
    ],
  };
}

async function readToolInputText(inputText: string | undefined, resolvedFilePath?: string): Promise<string> {
  if (typeof inputText === "string" && inputText.length > 0) {
    return inputText;
  }

  if (resolvedFilePath) {
    return await fs.readFile(resolvedFilePath, "utf8");
  }

  return "";
}

async function buildRuntimeStatusPayload(
  server: McpServer,
  params: {
    serverName: string;
    serverVersion: string;
    workspaceRoot: string;
    packageName: string;
    defaultRuleset: string;
  },
) {
  const currentRoots = await listClientRoots(server);
  const sampling = await getSamplingSupport(server);
  const elicitation = await getElicitationSupport(server);
  const session = getSessionState();

  const latestKinds = [
    session.latestValidation ? "validation" : null,
    session.latestFixes ? "fixes" : null,
    session.latestSampling ? "sampling" : null,
    session.latestElicitation ? "elicitation" : null,
  ].filter((value): value is string => !!value);

  return buildRuntimeStatusJson({
    serverName: params.serverName,
    serverVersion: params.serverVersion,
    workspaceRoot: params.workspaceRoot,
    packageName: params.packageName,
    defaultRuleset: params.defaultRuleset,
    roots: currentRoots,
    ai: {
      enabled: readBoolEnv("AMV_ENABLE_AI_RULES", false),
      provider: readEnv("AMV_AGENT_PROVIDER"),
      model: readEnv("AMV_AGENT_MODEL"),
    },
    sampling,
    elicitation: {
      supported: elicitation.supported,
      form: elicitation.modes.form,
      url: elicitation.modes.url,
    },
    session: {
      historyCount: session.history.length,
      latestKinds,
    },
  });
}

async function main() {
  const serverVersion = readEnv("AMV_EXTENSION_VERSION") ?? "0.0.0";
  const server = new McpServer({
    name: MCP_SERVER_NAME,
    version: serverVersion,
  });

  const workspaceRoot = await resolveCanonicalWorkspaceRoot();
  const pkgName = readEnv("AMV_PACKAGE_NAME") ?? "@sap/api-metadata-validator";
  const defaultRuleset = resolveRuleset();

  const catalog = await loadAgentCatalog({
    workspaceRoot,
    pkgName,
    defaultRuleset,
  });

  const initialClientRoots = await listClientRoots(server);

  server.registerResource(
    "amv-overview",
    `${MCP_RESOURCE_SCHEME}overview`,
    {
      title: "API Metadata Validator Overview",
      description: "Read-only overview of the API Metadata Validator MCP server, its tools, prompts, and resources.",
      mimeType: "text/markdown",
    },
    async (uri) =>
      textResource(
        uri,
        buildAmvOverviewMarkdown({
          defaultRuleset: defaultRuleset,
        }),
      ),
  );

  server.registerResource(
    "amv-current-config",
    `${MCP_RESOURCE_SCHEME}config/current`,
    {
      title: "API Metadata Validator Current Config",
      description: "Read-only non-secret API Metadata Validator MCP configuration snapshot.",
      mimeType: "application/json",
    },
    async (uri) => {
      const currentRoots = await listClientRoots(server);

      return jsonResource(
        uri,
        buildAmvCurrentConfigJson({
          workspaceRoot,
          pkgName,
          defaultRuleset,
          aiEnabled: readBoolEnv("AMV_ENABLE_AI_RULES", false),
          provider: readEnv("AMV_AGENT_PROVIDER"),
          model: readEnv("AMV_AGENT_MODEL"),
          roots: serializeRoots(currentRoots.length > 0 ? currentRoots : initialClientRoots),
        }),
      );
    },
  );

  server.registerResource(
    "api-metadata-validator-session-current",
    `${MCP_RESOURCE_SCHEME}session/current`,
    {
      title: "API Metadata Validator Session Current",
      description:
        "Read-only snapshot of the latest API Metadata Validator validation, fix, sampling, and elicitation activity in this MCP session.",
      mimeType: "application/json",
    },
    async (uri) => jsonResource(uri, buildCurrentSessionJson()),
  );

  server.registerResource(
    "api-metadata-validator-session-history",
    `${MCP_RESOURCE_SCHEME}session/history`,
    {
      title: "API Metadata Validator Session History",
      description: "Read-only history of recent API Metadata Validator MCP activity in this session.",
      mimeType: "application/json",
    },
    async (uri) => jsonResource(uri, buildSessionHistoryJson()),
  );

  server.registerResource(
    "api-metadata-validator-session-overview",
    `${MCP_RESOURCE_SCHEME}session/overview`,
    {
      title: "API Metadata Validator Session Overview",
      description: "Read-only overview of API Metadata Validator session context resources.",
      mimeType: "text/markdown",
    },
    async (uri) => textResource(uri, buildSessionOverviewMarkdown()),
  );

  server.registerResource(
    "api-metadata-validator-runtime-status",
    `${MCP_RESOURCE_SCHEME}runtime/status`,
    {
      title: "API Metadata Validator Runtime Status",
      description: "Read-only runtime status snapshot of the API Metadata Validator MCP server.",
      mimeType: "application/json",
    },
    async (uri) =>
      jsonResource(
        uri,
        await buildRuntimeStatusPayload(server, {
          serverName: MCP_SERVER_NAME,
          serverVersion: serverVersion,
          workspaceRoot,
          packageName: pkgName,
          defaultRuleset,
        }),
      ),
  );

  server.registerResource(
    "api-metadata-validator-runtime-diagnostics",
    `${MCP_RESOURCE_SCHEME}runtime/diagnostics`,
    {
      title: "API Metadata Validator Runtime Diagnostics",
      description: "Read-only human-readable runtime diagnostics for the API Metadata Validator MCP server.",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const status = await buildRuntimeStatusPayload(server, {
        serverName: MCP_SERVER_NAME,
        serverVersion: serverVersion,
        workspaceRoot,
        packageName: pkgName,
        defaultRuleset,
      });

      return textResource(
        uri,
        buildRuntimeDiagnosticsMarkdown({
          serverName: status.serverName,
          serverVersion: status.serverVersion,
          workspaceRoot: status.workspaceRoot,
          packageName: status.packageName,
          defaultRuleset: status.defaultRuleset,
          roots: [],
          ai: {
            enabled: status.ai.enabled,
            provider: status.ai.provider ?? undefined,
            model: status.ai.model ?? undefined,
          },
          sampling: {
            supported: status.clientCapabilities.sampling.supported,
            toolUseSupported: status.clientCapabilities.sampling.toolUseSupported,
          },
          elicitation: {
            supported: status.clientCapabilities.elicitation.supported,
            form: status.clientCapabilities.elicitation.form,
            url: status.clientCapabilities.elicitation.url,
          },
          session: {
            historyCount: status.session.historyCount,
            latestKinds: status.session.latestKinds,
          },
        }),
      );
    },
  );

  server.registerResource(
    "amv-ruleset-catalog",
    `${MCP_RESOURCE_SCHEME}rulesets/index`,
    {
      title: "API Metadata Validator Ruleset Catalog",
      description: "Read-only catalog of available api-metadata-validator rulesets.",
      mimeType: "application/json",
    },
    async (uri) =>
      jsonResource(
        uri,
        buildAmvRulesetCatalogJson({
          defaultRuleset,
          rulesets: catalog.rulesets,
        }),
      ),
  );

  server.registerResource(
    "amv-document-type-catalog",
    `${MCP_RESOURCE_SCHEME}document-types/index`,
    {
      title: "API Metadata Validator Document Type Catalog",
      description: "Read-only catalog of supported api-metadata-validator document types.",
      mimeType: "application/json",
    },
    async (uri) => jsonResource(uri, buildAmvDocumentTypeCatalogJson()),
  );

  server.registerResource(
    "amv-repair-workflow",
    `${MCP_RESOURCE_SCHEME}workflows/repair-loop`,
    {
      title: "API Metadata Validator Repair Workflow",
      description: "Read-only repair-loop workflow guidance for validate -> fix -> revalidate.",
      mimeType: "text/markdown",
    },
    async (uri) =>
      textResource(
        uri,
        buildAmvRepairWorkflowMarkdown({
          defaultRuleset: resolveRuleset(),
        }),
      ),
  );

  server.registerResource(
    "amv-generate-ord-workflow",
    `${MCP_RESOURCE_SCHEME}workflows/generate-ord`,
    {
      title: "API Metadata Validator Generate ORD Workflow",
      description: "Read-only workflow guidance for generating and validating ORD metadata.",
      mimeType: "text/markdown",
    },
    async (uri) =>
      textResource(
        uri,
        buildAmvGenerateOrdWorkflowMarkdown({
          defaultRuleset: resolveRuleset(),
        }),
      ),
  );

  server.registerResource(
    "api-metadata-validator-sampling-repair-workflow",
    `${MCP_RESOURCE_SCHEME}workflows/sampling-repair-assist`,
    {
      title: "API Metadata Validator Sampling Repair Assist",
      description: "Read-only workflow guidance for optional sampling-based repair assistance.",
      mimeType: "text/markdown",
    },
    async (uri) =>
      textResource(
        uri,
        buildAmvSamplingRepairWorkflowMarkdown({
          defaultRuleset,
        }),
      ),
  );

  server.registerResource(
    "api-metadata-validator-elicitation-repair-workflow",
    `${MCP_RESOURCE_SCHEME}workflows/elicitation-repair-context`,
    {
      title: "API Metadata Validator Elicitation Repair Context",
      description: "Read-only workflow guidance for optional user elicitation when repair context is missing.",
      mimeType: "text/markdown",
    },
    async (uri) =>
      textResource(
        uri,
        buildAmvElicitationRepairWorkflowMarkdown({
          defaultRuleset,
        }),
      ),
  );

  server.registerResource(
    "amv-ruleset-summary",
    new ResourceTemplate(`${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/summary`, { list: undefined }),
    {
      title: "API Metadata Validator Ruleset Summary",
      description: "Read-only ruleset summary resource for a specific API Metadata Validator ruleset.",
      mimeType: "application/json",
    },
    async (uri, { ruleset }) => {
      const workspaceRoot = await resolveCanonicalWorkspaceRoot();
      const pkgName = readEnv("AMV_PACKAGE_NAME") ?? "@sap/api-metadata-validator";

      const output = await buildAmvRulesetSummaryJson({
        workspaceRoot,
        pkgName,
        ruleset: String(ruleset),
        maxRules: 25,
      });

      return jsonResource(uri, output);
    },
  );

  server.registerResource(
    "amv-ruleset-document-type-summary",
    new ResourceTemplate(`${MCP_RESOURCE_SCHEME}rulesets/{ruleset}/document-types/{documentType}`, { list: undefined }),
    {
      title: "API Metadata Validator Ruleset by Document Type",
      description: "Read-only ruleset preview filtered to a specific API Metadata Validator document type.",
      mimeType: "application/json",
    },
    async (uri, { ruleset, documentType }) => {
      const workspaceRoot = await resolveCanonicalWorkspaceRoot();
      const pkgName = readEnv("AMV_PACKAGE_NAME") ?? "@sap/api-metadata-validator";

      const output = await buildAmvRulesetSummaryJson({
        workspaceRoot,
        pkgName,
        ruleset: String(ruleset),
        documentType: String(documentType),
        maxRules: 25,
      });

      return jsonResource(uri, output);
    },
  );

  server.registerTool(
    "validate_api_metadata",
    {
      title: "Validate API Metadata",
      description:
        "Validate API metadata such as OpenAPI, ORD, AsyncAPI, EDMX, GraphQL, or JSON/YAML API descriptors using API Metadata Validator. This is the core validation tool used by the API Metadata Validator repair and generation prompts.",
      annotations: {
        title: "Validate API Metadata",
        readOnlyHint: true,
      },
      inputSchema: {
        filePath: z.string().optional(),
        text: z.string().optional(),
        languageId: z.string().optional(),
        ruleset: z.string().optional(),
        includeAiRules: z.boolean().optional(),
        maxFindings: z.number().int().positive().max(200).optional(),
        workspaceRoot: z.string().optional(),
      },
      outputSchema: validateOutputSchema,
    },
    async (input) => {
      const { resolvedWorkspaceRoot, resolvedFilePath } = await resolveWorkspaceContext({
        server,
        workspaceRoot: input.workspaceRoot,
        filePath: input.filePath,
      });

      const text = await readToolInputText(input.text, resolvedFilePath);

      if (!text.trim()) {
        throw new Error("Provide either text or filePath for API Metadata Validator validation.");
      }

      const llmConfig = input.includeAiRules === false ? undefined : buildLlmConfigFromEnv();

      const result = await validateAgentTextDirect({
        workspaceRoot: resolvedWorkspaceRoot,
        pkgName: readEnv("AMV_PACKAGE_NAME") ?? "@sap/api-metadata-validator",
        ignoreOverrides: readBoolEnv("AMV_IGNORE_OVERRIDES", false),
        quiet: readBoolEnv("AMV_QUIET", false),
        params: {
          uri: resolvedFilePath ? URI.file(resolvedFilePath).toString() : null,
          documentFsPath: resolvedFilePath,
          documentText: text,
          languageId: input.languageId,
          ruleset: resolveRuleset(input.ruleset),
          llmConfig,
          maxProblems: input.maxFindings,
        },
      });

      const usedInlineText = typeof input.text === "string" && input.text.length > 0;
      const relatedResources = buildValidationRelatedResources({
        ruleset: result.rulesetResolved ?? resolveRuleset(input.ruleset),
        invalid: !result.valid,
      });

      const output = toValidationPayload(result, {
        resolvedFilePath: resolvedFilePath ?? null,
        sourceFilePath: input.filePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        usedInlineText,
        relatedResources,
      });

      recordValidationSnapshot({
        sourceFilePath: input.filePath ?? null,
        resolvedFilePath: resolvedFilePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        ruleset: output.ruleset,
        valid: output.valid,
        summary: output.summary,
        message: output.message,
        relatedResources: output.relatedResources,
      });

      return {
        content: [
          { type: "text", text: JSON.stringify(output, null, 2) },
          ...output.relatedResources.map(toResourceLinkContent),
        ],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "get_ruleset_metadata",
    {
      title: "Get Ruleset Metadata",
      description:
        "Load API Metadata Validator ruleset metadata and optionally filter rules by document type, severity, and search query. Use this before generation or repair to understand which rules apply.",
      annotations: {
        title: "Get Ruleset Metadata",
        readOnlyHint: true,
      },
      inputSchema: {
        ruleset: z.string().optional(),
        filePath: z.string().optional(),
        workspaceRoot: z.string().optional(),
        documentType: z.string().optional(),
        query: z.string().optional(),
        severities: z.array(z.enum(["error", "warning", "info"])).optional(),
        maxRules: z.number().int().positive().max(500).optional(),
      },
      outputSchema: rulesetMetadataOutputSchema,
    },
    async (input) => {
      const { resolvedWorkspaceRoot, resolvedFilePath } = await resolveWorkspaceContext({
        server,
        workspaceRoot: input.workspaceRoot,
        filePath: input.filePath,
      });

      const output = await getRulesetMetadataForAgent({
        workspaceRoot: resolvedWorkspaceRoot,
        pkgName: readEnv("AMV_PACKAGE_NAME") ?? "@sap/api-metadata-validator",
        documentFsPath: resolvedFilePath,
        ruleset: resolveRuleset(input.ruleset),
        documentType: input.documentType ?? null,
        query: input.query ?? "",
        severities: input.severities,
        maxRules: input.maxRules,
      });

      const relatedResources = buildRulesetMetadataRelatedResources({
        ruleset: output.ruleset,
        documentType: output.filters.documentType,
      });

      const structuredOutput: Record<string, unknown> = {
        ...output,
        relatedResources,
      };

      return {
        content: [
          { type: "text", text: JSON.stringify(structuredOutput, null, 2) },
          ...relatedResources.map(toResourceLinkContent),
        ],
        structuredContent: structuredOutput,
      };
    },
  );

  server.registerTool(
    "apply_api_metadata_validator_fixes",
    {
      title: "Apply API Metadata Validator Fixes",
      description:
        "Run API Metadata Validator validation, apply deterministic suggestion-based fixes, and revalidate. This is the deterministic fix tool used by the API Metadata Validator repair workflow.",
      annotations: {
        title: "Apply API Metadata Validator Fixes",
        readOnlyHint: false,
      },
      inputSchema: {
        filePath: z.string().optional(),
        text: z.string().optional(),
        languageId: z.string().optional(),
        ruleset: z.string().optional(),
        includeAiRules: z.boolean().optional(),
        maxFindings: z.number().int().positive().max(200).optional(),
        workspaceRoot: z.string().optional(),
        codes: z.array(z.string()).optional(),
        writeToFile: z.boolean().optional(),
      },
      outputSchema: applyFixesOutputSchema,
    },
    async (input) => {
      const { resolvedWorkspaceRoot, resolvedFilePath } = await resolveWorkspaceContext({
        server,
        workspaceRoot: input.workspaceRoot,
        filePath: input.filePath,
      });
      const text = typeof input.text === "string" && input.text.length > 0 ? input.text : undefined;

      if (!text && !resolvedFilePath) {
        throw new Error("Provide either text or filePath for the API Metadata Validator fixes tool.");
      }

      const llmConfig = input.includeAiRules === false ? undefined : buildLlmConfigFromEnv();

      const result = await applyAmvSuggestionFixes({
        workspaceRoot: resolvedWorkspaceRoot,
        pkgName: readEnv("AMV_PACKAGE_NAME") ?? "@sap/api-metadata-validator",
        ignoreOverrides: readBoolEnv("AMV_IGNORE_OVERRIDES", false),
        quiet: readBoolEnv("AMV_QUIET", false),
        filePath: resolvedFilePath,
        text,
        languageId: input.languageId,
        ruleset: resolveRuleset(input.ruleset),
        llmConfig,
        maxProblems: input.maxFindings,
        codes: input.codes,
        writeToFile: !!input.writeToFile,
      });

      const usedInlineText = typeof input.text === "string" && input.text.length > 0;

      const beforeValidation = toValidationPayload(result.beforeValidation, {
        resolvedFilePath: resolvedFilePath ?? null,
        sourceFilePath: input.filePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        usedInlineText,
        relatedResources: buildValidationRelatedResources({
          ruleset: result.beforeValidation.rulesetResolved ?? resolveRuleset(input.ruleset),
          invalid: !result.beforeValidation.valid,
        }),
      });

      const afterValidation = toValidationPayload(result.afterValidation, {
        resolvedFilePath: resolvedFilePath ?? null,
        sourceFilePath: input.filePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        usedInlineText,
        relatedResources: buildValidationRelatedResources({
          ruleset: result.afterValidation.rulesetResolved ?? resolveRuleset(input.ruleset),
          invalid: !result.afterValidation.valid,
        }),
      });

      const relatedResources = buildApplyFixesRelatedResources({
        ruleset:
          result.afterValidation.rulesetResolved ??
          result.beforeValidation.rulesetResolved ??
          resolveRuleset(input.ruleset),
        stillInvalid: !result.afterValidation.valid,
      });

      const updatedTextPreview = truncateText(result.updatedText);

      const output = {
        updatedText: updatedTextPreview.text,
        updatedTextMeta: {
          originalLength: updatedTextPreview.originalLength,
          truncated: updatedTextPreview.truncated,
        },
        sourceFilePath: input.filePath ?? null,
        resolvedFilePath: resolvedFilePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        fileWritten: result.fileWritten,
        appliedCount: result.appliedCount,
        skippedCount: result.skippedCount,
        appliedFixes: result.appliedFixes,
        skippedFixes: result.skippedFixes,
        relatedResources,
        beforeValidation,
        afterValidation,
      };

      recordFixSnapshot({
        sourceFilePath: input.filePath ?? null,
        resolvedFilePath: resolvedFilePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        ruleset: afterValidation.ruleset,
        fileWritten: output.fileWritten,
        appliedCount: output.appliedCount,
        skippedCount: output.skippedCount,
        beforeValidation: {
          valid: beforeValidation.valid,
          summary: beforeValidation.summary,
        },
        afterValidation: {
          valid: afterValidation.valid,
          summary: afterValidation.summary,
        },
        relatedResources: output.relatedResources,
      });

      return {
        content: [
          { type: "text", text: JSON.stringify(output, null, 2) },
          ...relatedResources.map(toResourceLinkContent),
        ],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "suggest_api_metadata_repair",
    {
      title: "Suggest API Metadata Repair",
      description:
        "Use optional MCP sampling to generate non-deterministic repair guidance for remaining API Metadata Validator findings. This does not modify files and does not replace final validation.",
      annotations: {
        title: "Suggest API Metadata Repair",
        readOnlyHint: true,
      },
      inputSchema: {
        filePath: z.string().optional(),
        text: z.string().optional(),
        languageId: z.string().optional(),
        ruleset: z.string().optional(),
        documentType: z.string().optional(),
        workspaceRoot: z.string().optional(),
        maxFindings: z.number().int().positive().max(50).optional(),
      },
      outputSchema: samplingAssistOutputSchema,
    },
    async (input) => {
      const { resolvedWorkspaceRoot, resolvedFilePath } = await resolveWorkspaceContext({
        server,
        workspaceRoot: input.workspaceRoot,
        filePath: input.filePath,
      });

      const text = await readToolInputText(input.text, resolvedFilePath);

      if (!text.trim()) {
        throw new Error("Provide either text or filePath for API Metadata Validator sampling repair guidance.");
      }

      const validation = await validateAgentTextDirect({
        workspaceRoot: resolvedWorkspaceRoot,
        pkgName,
        ignoreOverrides: readBoolEnv("AMV_IGNORE_OVERRIDES", false),
        quiet: readBoolEnv("AMV_QUIET", false),
        params: {
          uri: resolvedFilePath ? URI.file(resolvedFilePath).toString() : null,
          documentFsPath: resolvedFilePath,
          documentText: text,
          languageId: input.languageId,
          ruleset: resolveRuleset(input.ruleset),
          maxProblems: input.maxFindings,
        },
      });

      const effectiveRuleset = validation.rulesetResolved ?? resolveRuleset(input.ruleset);
      const effectiveDocumentType = input.documentType ?? null;

      const relatedResources = buildSamplingAssistRelatedResources({
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
      });

      const sampling = await requestSamplingRepairAssist({
        server,
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
        validation,
        filePath: resolvedFilePath ?? null,
      });

      const output = {
        supported: sampling.supported,
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
        resolvedFilePath: resolvedFilePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        validationSummary: validation.summary,
        relatedResources,
        sampling: {
          supported: sampling.supported,
          model: sampling.model ?? null,
          stopReason: sampling.stopReason ?? null,
          text: sampling.text ?? null,
          error: sampling.error ?? null,
        },
      };

      recordSamplingSnapshot({
        resolvedFilePath: resolvedFilePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
        supported: output.supported,
        validationSummary: output.validationSummary,
        relatedResources: output.relatedResources,
        sampling: output.sampling,
      });

      return {
        content: [
          { type: "text", text: JSON.stringify(output, null, 2) },
          ...relatedResources.map(toResourceLinkContent),
        ],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "collect_api_metadata_repair_context",
    {
      title: "Collect API Metadata Repair Context",
      description:
        "Use optional MCP elicitation to collect missing non-sensitive repair context from the user when API Metadata Validator findings cannot be resolved deterministically.",
      annotations: {
        title: "Collect API Metadata Repair Context",
        readOnlyHint: true,
      },
      inputSchema: {
        filePath: z.string().optional(),
        text: z.string().optional(),
        languageId: z.string().optional(),
        ruleset: z.string().optional(),
        documentType: z.string().optional(),
        workspaceRoot: z.string().optional(),
        maxFindings: z.number().int().positive().max(50).optional(),
      },
      outputSchema: elicitationAssistOutputSchema,
    },
    async (input) => {
      const { resolvedWorkspaceRoot, resolvedFilePath } = await resolveWorkspaceContext({
        server,
        workspaceRoot: input.workspaceRoot,
        filePath: input.filePath,
      });

      const text = await readToolInputText(input.text, resolvedFilePath);

      if (!text.trim()) {
        throw new Error("Provide either text or filePath for API Metadata Validator repair context elicitation.");
      }

      const validation = await validateAgentTextDirect({
        workspaceRoot: resolvedWorkspaceRoot,
        pkgName,
        ignoreOverrides: readBoolEnv("AMV_IGNORE_OVERRIDES", false),
        quiet: readBoolEnv("AMV_QUIET", false),
        params: {
          uri: resolvedFilePath ? URI.file(resolvedFilePath).toString() : null,
          documentFsPath: resolvedFilePath,
          documentText: text,
          languageId: input.languageId,
          ruleset: resolveRuleset(input.ruleset),
          maxProblems: input.maxFindings,
        },
      });

      const effectiveRuleset = validation.rulesetResolved ?? resolveRuleset(input.ruleset);
      const effectiveDocumentType = input.documentType ?? null;

      const relatedResources = buildElicitationAssistRelatedResources({
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
      });

      const elicitation = await requestRepairContextElicitation({
        server,
        validation,
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
        filePath: resolvedFilePath ?? null,
      });

      const output = {
        supported: elicitation.supported,
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
        resolvedFilePath: resolvedFilePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        validationSummary: validation.summary,
        relatedResources,
        elicitation: {
          supported: elicitation.supported,
          action: elicitation.action ?? null,
          content: elicitation.content ?? null,
          error: elicitation.error ?? null,
        },
      };

      recordElicitationSnapshot({
        resolvedFilePath: resolvedFilePath ?? null,
        resolvedWorkspaceRoot: resolvedWorkspaceRoot ?? null,
        ruleset: effectiveRuleset,
        documentType: effectiveDocumentType,
        supported: output.supported,
        validationSummary: output.validationSummary,
        relatedResources: output.relatedResources,
        elicitation: output.elicitation,
      });

      return {
        content: [
          { type: "text", text: JSON.stringify(output, null, 2) },
          ...relatedResources.map(toResourceLinkContent),
        ],
        structuredContent: output,
      };
    },
  );

  const runtimeStatusOutputSchema = {
    serverName: z.string(),
    serverVersion: z.string(),
    workspaceRoot: z.string(),
    packageName: z.string(),
    defaultRuleset: z.string(),
    ai: z.object({
      enabled: z.boolean(),
      provider: z.string().nullable(),
      model: z.string().nullable(),
    }),
    clientCapabilities: z.object({
      roots: z.object({
        supported: z.boolean(),
        count: z.number().int().nonnegative(),
      }),
      sampling: z.object({
        supported: z.boolean(),
        toolUseSupported: z.boolean(),
      }),
      elicitation: z.object({
        supported: z.boolean(),
        form: z.boolean(),
        url: z.boolean(),
      }),
    }),
    session: z.object({
      historyCount: z.number().int().nonnegative(),
      latestKinds: z.array(z.string()),
    }),
    health: z.object({
      ready: z.boolean(),
      mode: z.string(),
    }),
    relatedResources: z.array(relatedResourceSchema),
  };

  const clearSessionOutputSchema = {
    cleared: z.boolean(),
    before: z.object({
      latestValidation: z.string(),
      latestFixes: z.string(),
      latestSampling: z.string(),
      latestElicitation: z.string(),
      historyCount: z.number().int().nonnegative(),
    }),
    after: z.object({
      latestValidation: z.string(),
      latestFixes: z.string(),
      latestSampling: z.string(),
      latestElicitation: z.string(),
      historyCount: z.number().int().nonnegative(),
    }),
    relatedResources: z.array(relatedResourceSchema),
  };

  server.registerTool(
    "get_api_metadata_validator_runtime_status",
    {
      title: "Get API Metadata Validator Runtime Status",
      description: "Return a structured runtime and capability snapshot for the API Metadata Validator MCP server.",
      annotations: {
        title: "Get API Metadata Validator Runtime Status",
        readOnlyHint: true,
      },
      inputSchema: {
        type: z.literal("current").optional(),
      },
      outputSchema: runtimeStatusOutputSchema,
    },
    async () => {
      const status = await buildRuntimeStatusPayload(server, {
        serverName: MCP_SERVER_NAME,
        serverVersion: serverVersion,
        workspaceRoot,
        packageName: pkgName,
        defaultRuleset,
      });

      const relatedResources = dedupeRelatedResources([
        overviewResourceLink(),
        currentConfigResourceLink(),
        buildRelatedResourceLink({
          uri: `${MCP_RESOURCE_SCHEME}runtime/status`,
          name: "runtime-status",
          title: "API Metadata Validator Runtime Status",
          description: "Structured runtime status resource.",
          mimeType: "application/json",
        }),
        buildRelatedResourceLink({
          uri: `${MCP_RESOURCE_SCHEME}runtime/diagnostics`,
          name: "runtime-diagnostics",
          title: "API Metadata Validator Runtime Diagnostics",
          description: "Human-readable runtime diagnostics resource.",
          mimeType: "text/markdown",
        }),
      ]);

      const output = {
        ...status,
        relatedResources,
      };

      return {
        content: [
          { type: "text", text: JSON.stringify(output, null, 2) },
          ...relatedResources.map(toResourceLinkContent),
        ],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "clear_api_metadata_validator_session_context",
    {
      title: "Clear API Metadata Validator Session Context",
      description: "Clear the in-memory session context of the API Metadata Validator MCP server.",
      annotations: {
        title: "Clear API Metadata Validator Session Context",
        readOnlyHint: false,
      },
      inputSchema: {
        confirm: z.boolean(),
      },
      outputSchema: clearSessionOutputSchema,
    },
    async (input) => {
      if (!input.confirm) {
        throw new Error("confirm=true is required to clear API Metadata Validator session context.");
      }

      const before = getSessionSummary();
      clearSessionState();
      const after = getSessionSummary();

      const relatedResources = dedupeRelatedResources([
        overviewResourceLink(),
        buildRelatedResourceLink({
          uri: `${MCP_RESOURCE_SCHEME}session/current`,
          name: "session-current",
          title: "API Metadata Validator Session Current",
          description: "Current in-memory session snapshot.",
          mimeType: "application/json",
        }),
        buildRelatedResourceLink({
          uri: `${MCP_RESOURCE_SCHEME}session/history`,
          name: "session-history",
          title: "API Metadata Validator Session History",
          description: "Recent in-memory session history.",
          mimeType: "application/json",
        }),
        buildRelatedResourceLink({
          uri: `${MCP_RESOURCE_SCHEME}session/overview`,
          name: "session-overview",
          title: "API Metadata Validator Session Overview",
          description: "Overview of API Metadata Validator session resources.",
          mimeType: "text/markdown",
        }),
      ]);

      const output = {
        cleared: true,
        before,
        after,
        relatedResources,
      };

      return {
        content: [
          { type: "text", text: JSON.stringify(output, null, 2) },
          ...relatedResources.map(toResourceLinkContent),
        ],
        structuredContent: output,
      };
    },
  );

  server.registerPrompt(
    "api_metadata_validator_repair_loop",
    {
      title: "API Metadata Validator Repair Loop",
      description: "Guide the model through an API Metadata Validator validate-and-fix loop until no errors remain.",
      argsSchema: {
        filePath: z.string().optional(),
        ruleset: completable(z.string(), (value) => catalog.completeRulesets(value)).optional(),
        documentType: completable(z.string(), (value) => catalog.completeDocumentTypes(value)).optional(),
        writeToFile: z.boolean().optional(),
      },
    },
    async (args) => buildAmvRepairLoopPrompt(args),
  );

  server.registerPrompt(
    "api_metadata_validator_generate_ord",
    {
      title: "Generate ORD Document with API Metadata Validator",
      description:
        "Guide the model through generating an ORD document and iterating with API Metadata Validator until it validates cleanly.",
      argsSchema: {
        targetFilePath: z.string().optional(),
        ruleset: completable(z.string(), (value) => catalog.completeRulesets(value)).optional(),
        productName: z.string().optional(),
        packageName: z.string().optional(),
      },
    },
    async (args) => buildAmvGenerateOrdPrompt(args),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function run(): Promise<void> {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exit(1);
  }
}

void run();
