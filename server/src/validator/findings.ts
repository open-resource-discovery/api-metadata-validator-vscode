import * as path from "path";
import { URI } from "vscode-uri";

import type { ValidatorFinding } from "../../../shared/src/types";
import type { AmvApi, ValidatorApi } from "./moduleLoader";
import { asNum, getField, isRecord, normalizeFindingPath, toOptionalScalarString, toScalarString } from "./valueUtils";

function mapApiSeverity(sev: unknown): ValidatorFinding["severity"] {
  if (typeof sev === "number") {
    if (sev <= 0) return "error";
    if (sev === 1) return "warn";
    if (sev === 2) return "info";
    return "hint";
  }

  const s = String(sev ?? "").toLowerCase();
  if (s === "error") return "error";
  if (s === "warning" || s === "warn") return "warn";
  if (s === "info" || s === "information") return "info";
  return "hint";
}

function safeRangeFromApi(obj: unknown): {
  start: { line: number; character: number };
  end: { line: number; character: number };
} {
  const location = getField(obj, "location");
  const r = getField(obj, "range") ?? getField(location, "range") ?? location ?? null;

  const startRaw = getField(r, "start") ?? getField(obj, "start") ?? null;
  const endRaw = getField(r, "end") ?? getField(obj, "end") ?? null;

  const startLine = asNum(getField(startRaw, "line"), 0);
  const startChar = asNum(getField(startRaw, "character") ?? getField(startRaw, "column"), 0);
  const endLine = asNum(getField(endRaw, "line"), startLine);
  const endChar = asNum(getField(endRaw, "character") ?? getField(endRaw, "column"), startChar + 1);

  const start = { line: Math.max(0, startLine), character: Math.max(0, startChar) };
  const end = { line: Math.max(0, endLine), character: Math.max(0, endChar) };

  if (end.line === start.line && end.character <= start.character) {
    end.character = start.character + 1;
  }

  return { start, end };
}

function extractSuggestionFromMessage(rawMessage: string): {
  cleanedMessage: string;
  replacementText?: string;
} {
  const match = /^(.*?)\s+Suggestion:\s*(.*?)\s+Original Text:\s*(.*)$/s.exec(rawMessage);
  if (!match) {
    return { cleanedMessage: rawMessage };
  }

  const cleanedMessage = match[1]?.trim() || rawMessage;
  const replacementText = match[2]?.trim() || undefined;

  return {
    cleanedMessage,
    replacementText,
  };
}

function suggestionFromRaw(
  suggestionRaw: unknown,
  rawMessage: string,
  toRange: (rawRange: unknown) => ValidatorFinding["range"],
): {
  message: string;
  suggestion?: ValidatorFinding["suggestion"];
} {
  const fromMessage = extractSuggestionFromMessage(rawMessage);

  if (typeof suggestionRaw === "string" && suggestionRaw.trim()) {
    return {
      message: fromMessage.cleanedMessage,
      suggestion: {
        replacementText: suggestionRaw.trim(),
      },
    };
  }

  const suggestionObj = isRecord(suggestionRaw) ? suggestionRaw : null;
  const replacementText = suggestionObj?.replacementText ?? suggestionObj?.text ?? fromMessage.replacementText;

  if (!replacementText) {
    return {
      message: fromMessage.cleanedMessage,
    };
  }

  return {
    message: fromMessage.cleanedMessage,
    suggestion: {
      title: toOptionalScalarString(suggestionObj?.title),
      replacementText: toScalarString(replacementText, ""),
      range: suggestionObj?.range ? toRange(suggestionObj.range) : undefined,
    },
  };
}

export function findingsFromApiResult(api: ValidatorApi, result: unknown, fallbackSource: string): ValidatorFinding[] {
  const results = Array.isArray(result) ? result : [result];
  const out: ValidatorFinding[] = [];

  for (const r of results) {
    const fileSource = toScalarString(
      getField(r, "filePath") ?? getField(r, "file") ?? getField(r, "source"),
      fallbackSource,
    );
    const messagesRaw = getField(r, "messages");
    const messages = Array.isArray(messagesRaw) ? messagesRaw : [];

    for (const m of messages) {
      const code = toScalarString(getField(m, "code") ?? getField(m, "rule"), "unknown");
      const rawMessage = toScalarString(getField(m, "message") ?? getField(m, "msg"), "Unknown issue");
      const { message, suggestion } = suggestionFromRaw(getField(m, "suggestion"), rawMessage, (range) =>
        safeRangeFromApi({ range }),
      );

      const documentationUrlValue = getField(m, "documentationUrl");
      const documentationUrl =
        documentationUrlValue != null
          ? toOptionalScalarString(documentationUrlValue)
          : typeof api?.getRuleUrl === "function"
            ? toOptionalScalarString(api.getRuleUrl(code))
            : undefined;

      out.push({
        code,
        message,
        severity: mapApiSeverity(getField(m, "severity")),
        source: toScalarString(getField(m, "source"), fileSource),
        range: safeRangeFromApi(m),
        path: normalizeFindingPath(getField(m, "path") ?? getField(m, "jsonPath")),
        suggestion: suggestion?.replacementText ? suggestion : undefined,
        documentationUrl,
      });
    }
  }

  return out;
}

export function extHintFrom(documentFsPath?: string, documentUri?: string): string {
  const ext =
    (documentFsPath ? path.extname(documentFsPath) : "") ||
    (documentUri ? path.extname(URI.parse(documentUri).path ?? "") : "");

  const raw = ext.replace(/^\./, "").toLowerCase();
  if (!raw) return "txt";

  if (raw === "yml") return "yaml";
  if (raw === "gql" || raw === "graphqls") return "graphql";
  if (raw === "edmx") return "xml";

  return raw;
}

export function mapSeverity(sev: unknown): ValidatorFinding["severity"] {
  if (typeof sev === "string") {
    const s = sev.toLowerCase();
    if (s === "error") return "error";
    if (s === "warn" || s === "warning") return "warn";
    if (s === "info" || s === "information") return "info";
    return "hint";
  }

  if (typeof sev === "number") {
    if (sev <= 0) return "error";
    if (sev === 1) return "warn";
    if (sev === 2) return "info";
    return "hint";
  }

  return "warn";
}

function safeRange(obj: unknown): ValidatorFinding["range"] {
  const location = getField(obj, "location");
  const r = getField(obj, "range") ?? getField(location, "range") ?? location ?? null;
  const s = getField(r, "start") ?? getField(obj, "start") ?? { line: 0, character: 0 };
  const startLineDefault = asNum(getField(s, "line"), 0);
  const startCharDefault = asNum(getField(s, "character"), 0);
  const e = getField(r, "end") ?? getField(obj, "end") ?? { line: startLineDefault, character: startCharDefault + 1 };

  const start = {
    line: Math.max(0, Number(getField(s, "line") ?? 0)),
    character: Math.max(0, Number(getField(s, "character") ?? 0)),
  };
  const end = {
    line: Math.max(0, Number(getField(e, "line") ?? start.line)),
    character: Math.max(0, Number(getField(e, "character") ?? start.character + 1)),
  };

  if (end.line === start.line && end.character <= start.character) {
    end.character = start.character + 1;
  }

  return { start, end };
}

export function findingsFromAmvResult(api: AmvApi, result: unknown, fallbackSource: string): ValidatorFinding[] {
  const results = Array.isArray(result) ? result : [result];
  const out: ValidatorFinding[] = [];

  for (const r of results) {
    const messagesRaw = getField(r, "messages");
    const messages = Array.isArray(messagesRaw) ? messagesRaw : [];

    for (const m of messages) {
      const code = toScalarString(getField(m, "code") ?? getField(m, "rule"), "unknown");
      const rawMessage = toScalarString(getField(m, "message") ?? getField(m, "msg"), "Unknown issue");
      const { message, suggestion } = suggestionFromRaw(getField(m, "suggestion"), rawMessage, (range) =>
        safeRange({ range }),
      );

      const documentationUrlValue = getField(m, "documentationUrl");
      const documentationUrl =
        documentationUrlValue != null
          ? toOptionalScalarString(documentationUrlValue)
          : typeof api.getRuleUrl === "function"
            ? toOptionalScalarString(api.getRuleUrl(code))
            : undefined;

      out.push({
        code,
        message,
        severity: mapSeverity(getField(m, "severity")),
        source: fallbackSource,
        range: safeRange(m),
        path: normalizeFindingPath(getField(m, "path") ?? getField(m, "jsonPath")),
        suggestion: suggestion?.replacementText ? suggestion : undefined,
        documentationUrl,
      });
    }
  }

  return out;
}
