import * as path from "path";
import type { RulesetRuleItem, RuleSeverityKey } from "./types";

export const SUPPORTED_AMV_EXTENSIONS = new Set([
  ".yaml",
  ".yml",
  ".json",
  ".jsonc",
  ".graphql",
  ".gql",
  ".graphqls",
  ".edmx",
]);

const YAML_LIKE_EXTENSIONS = new Set([".yaml", ".yml"]);

const GRAPHQL_EXTENSIONS = new Set([".graphql", ".gql", ".graphqls"]);

const IGNORED_BASENAMES = new Set(["package.json", "package-lock.json", "tsconfig.json"]);

const AMV_SIGNATURE_RE =
  /(^|\n)\s*["']?(openapi|swagger|asyncapi|openResourceDiscovery|openResourceDiscoveryConfiguration)["']?\s*[:=]/im;

const AMV_YAML_SIGNATURE_RE =
  /(^|\n)\s*(openapi|swagger|asyncapi|openResourceDiscovery|openResourceDiscoveryConfiguration)\s*:\s*/im;

const ORD_CONFIG_YAML_SIGNATURE_RE = /(^|\n)\s*openResourceDiscoveryV1\s*:\s*(\n|$)/im;

const ORD_CONFIG_DOCS_YAML_SIGNATURE_RE = /(^|\n)\s*documents\s*:\s*(\n|$)/im;

const CSN_INTEROP_YAML_SIGNATURE_RE = /(^|\n)\s*csnInteropEffective\s*:\s*['"]?.+/im;

const CSN_DEFINITIONS_YAML_SIGNATURE_RE = /(^|\n)\s*definitions\s*:\s*(\n|$)/im;

const A2A_YAML_SIGNATURES = [
  /(^|\n)\s*protocolVersion\s*:\s*['"]?.+/im,
  /(^|\n)\s*capabilities\s*:\s*(\n|$)/im,
  /(^|\n)\s*defaultInputModes\s*:\s*(\n|$)/im,
  /(^|\n)\s*defaultOutputModes\s*:\s*(\n|$)/im,
  /(^|\n)\s*skills\s*:\s*(\n|$)/im,
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function hasNonEmptyString(obj: Record<string, unknown>, key: string): boolean {
  const v = obj[key];
  return typeof v === "string" && v.trim().length > 0;
}

function hasNonEmptyStringArray(obj: Record<string, unknown>, key: string): boolean {
  const v = obj[key];
  return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x.trim().length > 0);
}

export function isOrdConfigurationObject(obj: Record<string, unknown>): boolean {
  const root = obj.openResourceDiscoveryV1;
  if (!isRecord(root)) return false;

  const docs = root.documents;
  if (!Array.isArray(docs) || docs.length === 0) return false;

  return docs.every((doc) => {
    if (!isRecord(doc) || !hasNonEmptyString(doc, "url")) return false;

    const accessStrategies = doc.accessStrategies;
    if (accessStrategies === undefined) return true;

    return (
      Array.isArray(accessStrategies) && accessStrategies.every((s) => isRecord(s) && hasNonEmptyString(s, "type"))
    );
  });
}

export function isCsnInteropObject(obj: Record<string, unknown>): boolean {
  if (!hasNonEmptyString(obj, "csnInteropEffective")) return false;

  const definitions = obj.definitions;
  if (!isRecord(definitions) || Object.keys(definitions).length === 0) return false;

  return Object.values(definitions).some((def) => isRecord(def) && hasNonEmptyString(def, "kind"));
}

function isA2aCapabilities(v: unknown): boolean {
  if (!isRecord(v)) return false;

  return ["streaming", "pushNotifications", "stateTransitionHistory"].some((key) => typeof v[key] === "boolean");
}

function isA2aSkill(v: unknown): boolean {
  return (
    isRecord(v) && hasNonEmptyString(v, "id") && hasNonEmptyString(v, "name") && hasNonEmptyString(v, "description")
  );
}

export function isA2aAgentCardObject(obj: Record<string, unknown>): boolean {
  if (
    !hasNonEmptyString(obj, "protocolVersion") ||
    !hasNonEmptyString(obj, "name") ||
    !hasNonEmptyString(obj, "description") ||
    !hasNonEmptyString(obj, "url") ||
    !hasNonEmptyString(obj, "version") ||
    !isA2aCapabilities(obj.capabilities) ||
    !hasNonEmptyStringArray(obj, "defaultInputModes") ||
    !hasNonEmptyStringArray(obj, "defaultOutputModes")
  ) {
    return false;
  }

  const skills = obj.skills;
  return Array.isArray(skills) && skills.length > 0 && skills.every(isA2aSkill);
}

function looksLikeAmvDocument(fsPath: string | undefined, languageId: string, text: string): boolean {
  if (!text) return false;

  if (fsPath) {
    const base = path.basename(fsPath).toLowerCase();
    if (
      base === "package.json" ||
      base === "package-lock.json" ||
      base === "tsconfig.json" ||
      base === "settings.json"
    ) {
      return false;
    }
  }

  const lid = String(languageId ?? "").toLowerCase();

  if (lid === "graphql") return true;

  if (lid === "xml") {
    const head = text.slice(0, 8000);
    return /<\s*(?:edmx:)?Edmx\b/i.test(head) || /\bxmlns:edmx\b/i.test(head);
  }

  if (lid !== "yaml" && lid !== "json" && lid !== "jsonc") return false;

  const obj = parseJsonObject(text);
  if (obj) {
    if (typeof obj.openapi === "string") return true;
    if (typeof obj.swagger === "string") return true;
    if (typeof obj.asyncapi === "string") return true;
    if ("openResourceDiscovery" in obj) return true;
    if ("openResourceDiscoveryConfiguration" in obj) return true;
    if (isOrdConfigurationObject(obj)) return true;
    if (isCsnInteropObject(obj)) return true;
    if (isA2aAgentCardObject(obj)) return true;
  }

  const head = text.slice(0, 20000);

  if (AMV_YAML_SIGNATURE_RE.test(head) || AMV_SIGNATURE_RE.test(head)) return true;

  // ORD config: JSON and YAML
  if (
    (/"openResourceDiscoveryV1"\s*:\s*\{/.test(head) && /"documents"\s*:\s*\[/.test(head)) ||
    (ORD_CONFIG_YAML_SIGNATURE_RE.test(head) && ORD_CONFIG_DOCS_YAML_SIGNATURE_RE.test(head))
  ) {
    return true;
  }

  // CSN interop: JSON and YAML
  if (
    (/"csnInteropEffective"\s*:\s*"/.test(head) && /"definitions"\s*:\s*\{/.test(head)) ||
    (CSN_INTEROP_YAML_SIGNATURE_RE.test(head) && CSN_DEFINITIONS_YAML_SIGNATURE_RE.test(head))
  ) {
    return true;
  }

  // A2A agent card: JSON and YAML
  if (
    (/"protocolVersion"\s*:\s*"/.test(head) &&
      /"capabilities"\s*:\s*\{/.test(head) &&
      /"defaultInputModes"\s*:\s*\[/.test(head) &&
      /"defaultOutputModes"\s*:\s*\[/.test(head) &&
      /"skills"\s*:\s*\[/.test(head)) ||
    A2A_YAML_SIGNATURES.every((re) => re.test(head))
  ) {
    return true;
  }

  return false;
}

export function hasSupportedAmvExtension(fsPath: string | undefined): boolean {
  if (!fsPath) return false;
  const ext = path.extname(fsPath).toLowerCase();
  return SUPPORTED_AMV_EXTENSIONS.has(ext);
}

export function isIgnoredAmvFile(fsPath: string | undefined): boolean {
  if (!fsPath) return false;

  const base = path.basename(fsPath).toLowerCase();
  if (IGNORED_BASENAMES.has(base)) return true;

  const normalized = fsPath.replace(/\\/g, "/").toLowerCase();
  return normalized.endsWith("/.vscode/settings.json");
}

export function isSupportedAmvDocument(params: { fsPath: string | undefined; text: string }): boolean {
  const { fsPath, text } = params;

  if (!fsPath) return false;
  if (isIgnoredAmvFile(fsPath)) return false;

  const ext = path.extname(fsPath).toLowerCase();
  if (!SUPPORTED_AMV_EXTENSIONS.has(ext)) return false;

  let languageId = "plaintext";

  if (YAML_LIKE_EXTENSIONS.has(ext)) languageId = "yaml";
  else if (ext === ".json") languageId = "json";
  else if (ext === ".jsonc") languageId = "jsonc";
  else if (GRAPHQL_EXTENSIONS.has(ext)) languageId = "graphql";
  else if (ext === ".edmx") languageId = "xml";

  return looksLikeAmvDocument(fsPath, languageId, text);
}

export function normalizeRuleSeverity(severity: RulesetRuleItem["severity"]): RuleSeverityKey | null {
  if (severity === "error") return "error";
  if (severity === "warn") return "warning";
  if (severity === "info") return "info";
  return null;
}
