import type { AmvSettings, RulesetMetadataPayload, RulesetRuleItem } from "../../../../shared/src/types";
import { loadRulesetMetadata } from "../../validator/rulesetMetadata";
import { countAgentRulesBySeverity, filterRulesForAgentMetadata, type AgentRuleSeverity } from "./rulesetFilter";

export interface AgentRulesetMetadataRequest {
  workspaceRoot?: string;
  pkgName?: string;
  documentFsPath?: string;
  ruleset?: string;
  documentType?: string | null;
  query?: string;
  severities?: AgentRuleSeverity[];
  maxRules?: number;
}

export interface AgentRulesetMetadataResult {
  ruleset: string;
  rulesetUrl?: string | null;
  totalRules: number;
  returnedRules: number;
  counts: Record<AgentRuleSeverity, number>;
  filters: {
    documentType: string | null;
    query: string;
    severities: AgentRuleSeverity[];
    maxRules: number;
  };
  rules: RulesetRuleItem[];
}

function clampMaxRules(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 100;
  return Math.min(Math.max(Math.floor(value), 1), 500);
}

function resolveRulesetId(ruleset?: string): string {
  const value = String(ruleset ?? "").trim();
  if (value) return value;

  const envDefault = String(process.env.AMV_DEFAULT_RULESET ?? "").trim();
  if (envDefault) return envDefault;

  return "sap:core:v1";
}

function createMinimalSettings(pkgName: string): AmvSettings {
  return {
    validator: {
      internalPackage: pkgName,
      publicPackage: pkgName,
    },
  } as unknown as AmvSettings;
}

export async function getRulesetMetadataForAgent(
  request: AgentRulesetMetadataRequest,
): Promise<AgentRulesetMetadataResult> {
  const workspaceRoot = String(request.workspaceRoot ?? "").trim();
  if (!workspaceRoot) {
    throw new Error("No workspace root was available to resolve the API Metadata Validator package.");
  }

  const ruleset = resolveRulesetId(request.ruleset);
  const pkgName = String(request.pkgName ?? "").trim() || "@sap/api-metadata-validator";
  const maxRules = clampMaxRules(request.maxRules);

  const payload = (await loadRulesetMetadata({
    settings: createMinimalSettings(pkgName),
    workspaceRoot,
    documentFsPath: request.documentFsPath,
    ruleset,
  })) as RulesetMetadataPayload | null;

  if (!payload) {
    throw new Error(`Ruleset metadata could not be loaded for "${ruleset}".`);
  }

  const filtered = filterRulesForAgentMetadata({
    items: Array.isArray(payload.rules) ? payload.rules : [],
    documentType: request.documentType ?? null,
    query: request.query ?? "",
    severities: Array.isArray(request.severities) ? request.severities : [],
  });

  const capped = filtered.slice(0, maxRules);

  return {
    ruleset: payload.ruleset || ruleset,
    rulesetUrl: payload.rulesetUrl ?? null,
    totalRules: Array.isArray(payload.rules) ? payload.rules.length : 0,
    returnedRules: capped.length,
    counts: countAgentRulesBySeverity(filtered),
    filters: {
      documentType: request.documentType ?? null,
      query: String(request.query ?? ""),
      severities: Array.isArray(request.severities) ? request.severities : [],
      maxRules,
    },
    rules: capped,
  };
}
