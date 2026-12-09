import type { RulesetRuleItem } from "../../../shared/src/types";
import type { RuleSeverityKey } from "./types";

export function normalizeRuleSeverity(severity: RulesetRuleItem["severity"]): RuleSeverityKey | null {
  if (severity === "error") return "error";
  if (severity === "warn") return "warning";
  if (severity === "info") return "info";
  return null;
}

function normalizeFormatKey(value: string): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function getDocumentFormatKeys(documentType: string): Set<string> {
  const aliases = (() => {
    switch (documentType) {
      case "openapi2":
        return [
          "openapi",
          "oas",
          "swagger",
          "oas2",
          "oas20",
          "oas2_0",
          "openapi2",
          "openapi20",
          "openapi2_0",
          "isopenapiv2",
          "isopenapi2",
        ];

      case "openapi3":
        return [
          "openapi",
          "oas",
          "oas3",
          "oas30",
          "oas31",
          "oas3_0",
          "oas3_1",
          "openapi3",
          "openapi30",
          "openapi31",
          "openapi3_0",
          "openapi3_1",
          "isopenapiv3",
          "isopenapiv30",
          "isopenapiv31",
          "isopenapi3",
        ];

      case "asyncapi":
        return [
          "aas",
          "aas2",
          "aas20",
          "aas21",
          "aas22",
          "aas23",
          "aas24",
          "aas25",
          "aas26",
          "aas2_0",
          "aas2_1",
          "aas2_2",
          "aas2_3",
          "aas2_4",
          "aas2_5",
          "aas2_6",
          "aas3",
          "aas30",
          "aas3_0",
          "asyncapi",
          "asyncapi2",
          "asyncapi20",
          "asyncapi21",
          "asyncapi22",
          "asyncapi23",
          "asyncapi24",
          "asyncapi25",
          "asyncapi26",
          "asyncapi2_0",
          "asyncapi2_1",
          "asyncapi2_2",
          "asyncapi2_3",
          "asyncapi2_4",
          "asyncapi2_5",
          "asyncapi2_6",
          "asyncapi3",
          "asyncapi30",
          "asyncapi3_0",
          "isasyncapiv2",
          "isasyncapiv3",
          "isasyncapi2",
          "isasyncapi3",
        ];

      case "ordDocument":
        return [
          "ord",
          "ordv1",
          "orddocument",
          "orddocumentv1",
          "openresourcediscovery",
          "openresourcediscoveryv1",
          "openresourcediscoverydocument",
          "openresourcediscoverydocumentv1",
          "isord",
          "isordv1",
          "isorddocument",
          "isorddocumentv1",
          "isopenresourcediscovery",
          "isopenresourcediscoveryv1",
          "isopenresourcediscoverydocument",
          "isopenresourcediscoverydocumentv1",
        ];

      case "ordConfig":
        return [
          "ordconfig",
          "ordconfigv1",
          "ordconfiguration",
          "ordconfigurationv1",
          "openresourcediscoveryconfig",
          "openresourcediscoveryconfigv1",
          "openresourcediscoveryconfiguration",
          "openresourcediscoveryconfigurationv1",
          "isordconfig",
          "isordconfigv1",
          "isordconfiguration",
          "isordconfigurationv1",
          "isopenresourcediscoveryconfig",
          "isopenresourcediscoveryconfigv1",
          "isopenresourcediscoveryconfiguration",
          "isopenresourcediscoveryconfigurationv1",
        ];

      case "graphql":
        return ["graphql", "gql", "isgraphql"];

      case "edmx":
        return ["edmx", "isedmx"];

      case "csnInterop":
        return ["csn", "csninterop", "iscsn", "iscsninterop"];

      case "a2aAgentCard":
        return ["a2a", "a2aagentcard", "agentcard", "isa2aagentcard"];

      case "mcpServerCard":
        return ["mcp", "mcpserver", "mcpservercard", "servercard", "ismcpservercard"];

      default:
        return [documentType];
    }
  })();

  return new Set(aliases.map((alias) => normalizeFormatKey(alias)));
}

function ruleMatchesDocumentType(formats: string[] | undefined, documentType: string | null): boolean {
  if (!documentType || !Array.isArray(formats) || formats.length === 0) {
    return true;
  }

  const allowedFormats = getDocumentFormatKeys(documentType);
  const normalizedFormats = formats.map((format) => normalizeFormatKey(format));

  return normalizedFormats.some((format) => {
    if (allowedFormats.has(format)) {
      return true;
    }

    if (documentType === "openapi2") {
      return (
        format.startsWith("swagger") ||
        format.startsWith("oas2") ||
        format.startsWith("openapi2") ||
        format.startsWith("isopenapiv2") ||
        format.startsWith("isopenapi2")
      );
    }

    if (documentType === "openapi3") {
      return (
        format.startsWith("oas3") ||
        format.startsWith("openapi3") ||
        format.startsWith("isopenapiv3") ||
        format.startsWith("isopenapi3")
      );
    }

    if (documentType === "asyncapi") {
      return (
        format.startsWith("aas") ||
        format.startsWith("asyncapi") ||
        format.startsWith("isasyncapiv") ||
        format.startsWith("isasyncapi")
      );
    }

    if (documentType === "ordDocument") {
      return (
        (format.includes("ord") || format.includes("openresourcediscovery")) &&
        !format.includes("config") &&
        !format.includes("configuration")
      );
    }

    if (documentType === "ordConfig") {
      return (
        (format.includes("ord") || format.includes("openresourcediscovery")) &&
        (format.includes("config") || format.includes("configuration"))
      );
    }

    if (documentType === "graphql") {
      return format.includes("graphql") || format === "gql";
    }

    if (documentType === "edmx") {
      return format.includes("edmx");
    }

    if (documentType === "csnInterop") {
      return format.includes("csn");
    }

    if (documentType === "a2aAgentCard") {
      return format.includes("a2a") || format.includes("agentcard");
    }

    if (documentType === "mcpServerCard") {
      return format.includes("mcp") || format.includes("servercard");
    }

    return false;
  });
}

export function filterRulesBeforeSeverity(
  items: RulesetRuleItem[],
  documentType: string | null,
  query: string,
): RulesetRuleItem[] {
  const search = query.trim().toLowerCase();

  return items.filter((rule) => {
    if (!ruleMatchesDocumentType(rule.formats, documentType)) {
      return false;
    }

    if (search) {
      const haystack = `${rule.code} ${rule.description ?? ""}`.toLowerCase();
      if (!haystack.includes(search)) {
        return false;
      }
    }

    return true;
  });
}

export function filterRulesForDisplay(
  items: RulesetRuleItem[],
  documentType: string | null,
  query: string,
  enabledRuleSeverities: Set<RuleSeverityKey>,
): RulesetRuleItem[] {
  return filterRulesBeforeSeverity(items, documentType, query).filter((rule) => {
    const severityKey = normalizeRuleSeverity(rule.severity);
    return !!severityKey && enabledRuleSeverities.has(severityKey);
  });
}

export function countRulesBySeverity(items: RulesetRuleItem[]): Record<RuleSeverityKey, number> {
  const counts: Record<RuleSeverityKey, number> = {
    error: 0,
    warning: 0,
    info: 0,
  };

  for (const rule of items) {
    const severityKey = normalizeRuleSeverity(rule.severity);
    if (severityKey) counts[severityKey] += 1;
  }

  return counts;
}
