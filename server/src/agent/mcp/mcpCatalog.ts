import { loadAmvApi } from "../../validator/moduleLoader";

const SUPPORTED_DOCUMENT_TYPES = [
  "openapi2",
  "openapi3",
  "asyncapi",
  "ordDocument",
  "ordConfig",
  "graphql",
  "edmx",
  "csnInterop",
  "a2aAgentCard",
  "mcpServerCard",
] as const;

function normalizeValue(value: string): string {
  return value.trim().toLowerCase();
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

function filterByPrefix(values: string[], partial: string): string[] {
  const query = normalizeValue(partial);
  if (!query) return values;

  return values.filter((value) => normalizeValue(value).startsWith(query));
}

export interface AgentCatalog {
  workspaceRoot: string;
  pkgName: string;
  defaultRuleset: string;
  rulesets: string[];
  documentTypes: string[];
  completeRulesets(partial: string): string[];
  completeDocumentTypes(partial: string): string[];
}

export async function loadAgentCatalog(params: {
  workspaceRoot: string;
  pkgName: string;
  defaultRuleset: string;
}): Promise<AgentCatalog> {
  const { workspaceRoot, pkgName, defaultRuleset } = params;

  const api = await loadAmvApi(workspaceRoot, pkgName);
  const getAvailableRulesets =
    api && typeof (api as { getAvailableRulesets?: unknown }).getAvailableRulesets === "function"
      ? (api as { getAvailableRulesets: () => string[] }).getAvailableRulesets
      : undefined;

  const discoveredRulesets = getAvailableRulesets ? await Promise.resolve(getAvailableRulesets()) : [];
  const rulesets = uniqueSorted([...discoveredRulesets, defaultRuleset]);
  const documentTypes = [...SUPPORTED_DOCUMENT_TYPES];

  return {
    workspaceRoot,
    pkgName,
    defaultRuleset,
    rulesets,
    documentTypes,
    completeRulesets(partial: string) {
      return filterByPrefix(rulesets, partial).slice(0, 50);
    },
    completeDocumentTypes(partial: string) {
      return filterByPrefix(documentTypes, partial).slice(0, 50);
    },
  };
}

export function getSupportedDocumentTypes(): string[] {
  return [...SUPPORTED_DOCUMENT_TYPES];
}
