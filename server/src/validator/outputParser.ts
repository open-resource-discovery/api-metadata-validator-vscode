import { ValidatorFinding, FindingSeverity } from "../../../shared/src/types";
import { asNum, getField, isRecord, normalizeFindingPath, toOptionalScalarString, toScalarString } from "./valueUtils";

function mapSeverity(sev: unknown): FindingSeverity {
  // Spectral-style: 0 error, 1 warn, 2 info, 3 hint
  if (typeof sev === "number") {
    if (sev <= 0) return "error";
    if (sev === 1) return "warn";
    if (sev === 2) return "info";
    return "hint";
  }

  if (typeof sev === "string") {
    const s = sev.toLowerCase();
    if (s === "error") return "error";
    if (s === "warn" || s === "warning") return "warn";
    if (s === "info" || s === "information") return "info";
    return "hint";
  }

  return "warn";
}

function safePos(pos: unknown, fallback: { line: number; character: number }) {
  const hasColumn =
    getField(pos, "column") !== undefined ||
    getField(pos, "col") !== undefined ||
    getField(pos, "columnNumber") !== undefined;

  const rawLine = getField(pos, "line") ?? getField(pos, "lineNumber") ?? fallback.line;
  const rawChar =
    getField(pos, "character") ??
    getField(pos, "column") ??
    getField(pos, "col") ??
    getField(pos, "columnNumber") ??
    fallback.character;

  const line = asNum(rawLine, fallback.line);
  const character = asNum(rawChar, fallback.character);

  // If "column" is used, assume 1-based and convert to 0-based.
  const line0 = Math.max(0, hasColumn ? line - 1 : line);
  const ch0 = Math.max(0, hasColumn ? character - 1 : character);

  return { line: line0, character: ch0 };
}

function safeRange(obj: unknown) {
  const location = getField(obj, "location");
  const r = getField(obj, "range") ?? getField(location, "range") ?? location ?? null;

  const startObj =
    getField(r, "start") ?? getField(r, "begin") ?? getField(r, "from") ?? getField(obj, "start") ?? null;
  const start = safePos(startObj, { line: 0, character: 0 });

  const endObj = getField(r, "end") ?? getField(r, "finish") ?? getField(r, "to") ?? getField(obj, "end") ?? null;
  const end = safePos(endObj, { line: start.line, character: start.character + 1 });

  return { start, end };
}

export function parseValidatorJson(stdout: string, fallbackSource: string): ValidatorFinding[] {
  const trimmed = stdout.trim();

  const normalizeRoot = (root: unknown): unknown[] | null => {
    const flatten = (arr: unknown[]): unknown[] => {
      const out: unknown[] = [];

      for (const it of arr) {
        if (isRecord(it) && Array.isArray(it.messages)) {
          const fileSource = it.filePath ?? it.file ?? it.source ?? it.path;

          for (const m of it.messages) {
            if (isRecord(m)) out.push({ __fileSource: fileSource, ...m });
          }

          continue;
        }

        out.push(it);
      }

      return out;
    };

    if (Array.isArray(root)) return flatten(root);

    if (isRecord(root) && Array.isArray(root.messages)) {
      return flatten([{ filePath: root.filePath ?? root.file ?? root.source, messages: root.messages }]);
    }

    if (isRecord(root) && Array.isArray(root.results)) return flatten(root.results);
    if (isRecord(root) && Array.isArray(root.diagnostics)) return flatten(root.diagnostics);
    if (isRecord(root) && Array.isArray(root.files)) return flatten(root.files);

    return null;
  };

  let arr: unknown[] | null = null;

  try {
    const root = JSON.parse(trimmed);
    arr = normalizeRoot(root);
  } catch {
    const start = trimmed.indexOf("[");
    const end = trimmed.lastIndexOf("]");

    if (start >= 0 && end > start) {
      try {
        const root = JSON.parse(trimmed.slice(start, end + 1));
        arr = normalizeRoot(root);
      } catch {
        arr = null;
      }
    }
  }

  if (!arr) {
    return [
      {
        code: "amv-output-parse",
        message:
          "Validator output is not valid JSON. Extension enforces --format json; check validator installation/version.",
        severity: "error",
        source: fallbackSource,
        range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
      },
    ];
  }

  return arr.map((it): ValidatorFinding => {
    const suggestionRaw = getField(it, "suggestion");
    const suggestionObj = isRecord(suggestionRaw) ? suggestionRaw : null;

    const suggestion = suggestionObj
      ? {
          title: toOptionalScalarString(suggestionObj.title),
          replacementText: toScalarString(suggestionObj.replacementText ?? suggestionObj.text, ""),
          range: suggestionObj.range ? safeRange({ range: suggestionObj.range }) : undefined,
        }
      : undefined;

    const code = toScalarString(getField(it, "code") ?? getField(it, "rule"), "unknown");
    const message = toScalarString(getField(it, "message") ?? getField(it, "msg"), "Unknown issue");
    const source = toScalarString(getField(it, "source") ?? getField(it, "__fileSource"), fallbackSource);

    const documentationUrlRaw = getField(it, "documentationUrl") ?? getField(it, "url");
    const documentationUrl = toOptionalScalarString(documentationUrlRaw);

    return {
      code,
      message,
      severity: mapSeverity(getField(it, "severity")),
      source,
      range: safeRange(it),
      path: normalizeFindingPath(getField(it, "path")),
      suggestion: suggestion?.replacementText ? suggestion : undefined,
      documentationUrl,
    };
  });
}
