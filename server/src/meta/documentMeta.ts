import * as path from "path";

import type {
  AmvDocumentType,
  AmvFileType,
  AmvSettings,
  DocumentMeta,
  ResolvedValidator,
  ValidatorFinding,
} from "../../../shared/src/types";
import {
  isA2aAgentCardObject,
  isCsnInteropObject,
  isOrdConfigurationObject,
  parseJsonObject,
} from "../documentSupport";

function detectFileType(languageId: string, fsPath?: string): AmvFileType {
  const lid = String(languageId ?? "").toLowerCase();
  if (lid === "yaml") return "yaml";
  if (lid === "json") return "json";
  if (lid === "jsonc") return "jsonc";
  if (lid === "graphql") return "graphql";
  if (lid === "xml") return "xml";

  const ext = fsPath ? path.extname(fsPath).toLowerCase() : "";
  if (ext === ".yml" || ext === ".yaml") return "yaml";
  if (ext === ".json") return "json";
  if (ext === ".jsonc") return "jsonc";
  if (ext === ".graphql" || ext === ".gql" || ext === ".graphqls") return "graphql";
  if (ext === ".edmx" || ext === ".xml") return "xml";

  return "unknown";
}

function docTypeLabel(t: AmvDocumentType): string {
  switch (t) {
    case "openapi2":
      return "OpenAPI 2.0 (Swagger)";
    case "openapi3":
      return "OpenAPI 3.x";
    case "asyncapi":
      return "AsyncAPI";
    case "ordDocument":
      return "Open Resource Discovery (ORD) Document";
    case "ordConfig":
      return "ORD Configuration";
    case "graphql":
      return "GraphQL";
    case "edmx":
      return "EDMX (OData CSDL XML)";
    case "csnInterop":
      return "CSN Interop";
    case "a2aAgentCard":
      return "A2A Agent Card";
    case "mcpServerCard":
      return "MCP Server Card";
    default:
      return "Unknown";
  }
}

function inferDocTypeFromFindings(findings: ValidatorFinding[]): AmvDocumentType | undefined {
  const codes = findings.map((f) => String(f.code ?? "").toLowerCase());
  const hasPrefix = (p: string) => codes.some((c) => c === p || c.startsWith(p));

  if (codes.includes("sap-oas2-schema") || hasPrefix("sap-oas2")) return "openapi2";
  if (codes.includes("sap-oas3-schema") || hasPrefix("sap-oas3")) return "openapi3";
  if (hasPrefix("sap-asyncapi")) return "asyncapi";
  if (hasPrefix("sap-ord")) return "ordDocument";

  if (hasPrefix("sap-mcp-server-card")) return "mcpServerCard";
  if (hasPrefix("sap-a2a-agent-card")) return "a2aAgentCard";
  if (hasPrefix("sap-csn")) return "csnInterop";

  if (hasPrefix("sap-gql") || hasPrefix("sap-graphql")) return "graphql";

  return undefined;
}

function inferDocTypeFromText(
  fileType: AmvFileType,
  fsPath: string | undefined,
  text: string,
): AmvDocumentType | undefined {
  if (fileType === "graphql") return "graphql";

  const head = String(text ?? "").slice(0, 20000);
  const low = head.toLowerCase();

  if (fileType === "xml") {
    const ext = fsPath ? path.extname(fsPath).toLowerCase() : "";
    if (ext === ".edmx") return "edmx";
    if (low.includes("<edmx:edmx") || low.includes("xmlns:edmx")) return "edmx";
    return undefined;
  }

  const obj = parseJsonObject(text);
  if (obj) {
    if (isOrdConfigurationObject(obj)) return "ordConfig";
    if (isCsnInteropObject(obj)) return "csnInterop";
    if (isA2aAgentCardObject(obj)) return "a2aAgentCard";

    if (typeof obj.swagger === "string" && /^2(\.|$)/.test(obj.swagger)) return "openapi2";
    if (typeof obj.openapi === "string" && /^3(\.|$)/.test(obj.openapi)) return "openapi3";
    if (typeof obj.asyncapi === "string") return "asyncapi";
    if ("openResourceDiscoveryConfiguration" in obj) return "ordConfig";
    if ("openResourceDiscovery" in obj) return "ordDocument";
  }

  if (/(^|\n)\s*swagger\s*:\s*['"]?2(\.|$)/i.test(head)) return "openapi2";
  if (/(^|\n)\s*openapi\s*:\s*['"]?3\./i.test(head)) return "openapi3";
  if (/(^|\n)\s*asyncapi\s*:\s*['"]?\d/i.test(head)) return "asyncapi";
  if (/(^|\n)\s*["']?openResourceDiscoveryConfiguration["']?\s*:/i.test(head)) return "ordConfig";
  if (/(^|\n)\s*["']?openResourceDiscovery["']?\s*:/i.test(head)) return "ordDocument";

  if (
    (/"openResourceDiscoveryV1"\s*:\s*\{/.test(head) && /"documents"\s*:\s*\[/.test(head)) ||
    (/(^|\n)\s*openResourceDiscoveryV1\s*:\s*(\n|$)/im.test(head) && /(^|\n)\s*documents\s*:\s*(\n|$)/im.test(head))
  ) {
    return "ordConfig";
  }

  if (
    (/"csnInteropEffective"\s*:\s*"/.test(head) && /"definitions"\s*:\s*\{/.test(head)) ||
    (/(^|\n)\s*csnInteropEffective\s*:\s*['"]?.+/im.test(head) && /(^|\n)\s*definitions\s*:\s*(\n|$)/im.test(head))
  ) {
    return "csnInterop";
  }

  if (
    (/"protocolVersion"\s*:\s*"/.test(head) &&
      /"capabilities"\s*:\s*\{/.test(head) &&
      /"defaultInputModes"\s*:\s*\[/.test(head) &&
      /"defaultOutputModes"\s*:\s*\[/.test(head) &&
      /"skills"\s*:\s*\[/.test(head)) ||
    (/(^|\n)\s*protocolVersion\s*:\s*['"]?.+/im.test(head) &&
      /(^|\n)\s*capabilities\s*:\s*(\n|$)/im.test(head) &&
      /(^|\n)\s*defaultInputModes\s*:\s*(\n|$)/im.test(head) &&
      /(^|\n)\s*defaultOutputModes\s*:\s*(\n|$)/im.test(head) &&
      /(^|\n)\s*skills\s*:\s*(\n|$)/im.test(head))
  ) {
    return "a2aAgentCard";
  }

  return undefined;
}

export function buildMeta(params: {
  fsPath: string | undefined;
  languageId: string;
  text: string;
  settings: AmvSettings;
  resolvedRuleset: string;
  validator: ResolvedValidator | null;
  findings: ValidatorFinding[];
}): DocumentMeta {
  const fileType = detectFileType(params.languageId, params.fsPath);

  const fromFindings = inferDocTypeFromFindings(params.findings);
  const fromText = inferDocTypeFromText(fileType, params.fsPath, params.text);
  const documentType = fromText ?? fromFindings ?? "unknown";

  const policyLevel = params.resolvedRuleset && params.resolvedRuleset.trim() ? params.resolvedRuleset : null;

  return {
    fileType,
    documentType,
    documentTypeLabel: docTypeLabel(documentType),
    policyLevel,
    autoRun: params.settings.run !== "manual",
    run: params.settings.run,
    validator: params.validator
      ? { kind: params.validator.kind, distribution: params.settings.validator.distribution }
      : undefined,
  };
}
