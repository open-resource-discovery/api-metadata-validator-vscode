import * as path from "path";
import { Diagnostic, DiagnosticSeverity } from "vscode-languageserver/node";
import { URI } from "vscode-uri";

import type { DocumentMeta, ValidatorFinding } from "../../../shared/src/types";
import { LOG_PREFIX } from "../constants";

type DiagnosticSuggestion = NonNullable<ValidatorFinding["suggestion"]>;

type DiagnosticsConnection = {
  sendDiagnostics: (params: { uri: string; diagnostics: Diagnostic[] }) => void;
  sendNotification: (method: string, params?: unknown) => void | Promise<unknown>;
  console: {
    log: (message: string) => void;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function readSuggestionFromDiagnostic(diag: Diagnostic): DiagnosticSuggestion | undefined {
  const data = (diag as Diagnostic & { data?: unknown }).data;
  if (!isRecord(data)) return undefined;

  const suggestion = data.suggestion;
  if (!isRecord(suggestion)) return undefined;
  if (typeof suggestion.replacementText !== "string" || suggestion.replacementText.length === 0) return undefined;

  const title = typeof suggestion.title === "string" ? suggestion.title : undefined;
  const range = suggestion.range as DiagnosticSuggestion["range"] | undefined;

  return {
    title,
    replacementText: suggestion.replacementText,
    range,
  };
}

function toDiag(f: ValidatorFinding): Diagnostic {
  const sev =
    f.severity === "error"
      ? DiagnosticSeverity.Error
      : f.severity === "warn"
        ? DiagnosticSeverity.Warning
        : f.severity === "info"
          ? DiagnosticSeverity.Information
          : DiagnosticSeverity.Hint;

  const d: Diagnostic = {
    range: f.range,
    severity: sev,
    source: "api-metadata-validator",
    code: f.code,
    message: f.message,
  };

  if (f.suggestion?.replacementText) {
    (d as Diagnostic & { data?: unknown }).data = { suggestion: f.suggestion };
  }

  return d;
}

function resolveTargetUri(rootUri: string, rootFsPath: string | undefined, source: string | undefined): string {
  if (!source) return rootUri;
  if (source.startsWith("file://")) return source;

  if (path.isAbsolute(source)) return URI.file(source).toString();

  if (rootFsPath) {
    const abs = path.resolve(path.dirname(rootFsPath), source);
    return URI.file(abs).toString();
  }

  return rootUri;
}

function groupDiagnosticsBySource(
  rootUri: string,
  rootFsPath: string | undefined,
  findings: ValidatorFinding[],
): Map<string, Diagnostic[]> {
  const byUri = new Map<string, Diagnostic[]>();

  for (const f of findings) {
    const targetUri = resolveTargetUri(rootUri, rootFsPath, f.source);
    const arr = byUri.get(targetUri) ?? [];
    arr.push(toDiag(f));
    byUri.set(targetUri, arr);
  }

  return byUri;
}

export class DiagnosticsPublisher {
  private readonly contribBySourceUri = new Map<string, Map<string, Diagnostic[]>>();
  private readonly sourcesByRootUri = new Map<string, Set<string>>();

  constructor(private readonly connection: DiagnosticsConnection) {}

  private setRootDiagnostics(rootUri: string, groupedBySourceUri: Map<string, Diagnostic[]>) {
    const prevSources = this.sourcesByRootUri.get(rootUri) ?? new Set<string>();
    const nextSources = new Set<string>(groupedBySourceUri.keys());
    const affectedSources = new Set<string>([...prevSources, ...nextSources]);

    for (const oldSource of prevSources) {
      if (nextSources.has(oldSource)) continue;

      const inner = this.contribBySourceUri.get(oldSource);
      if (!inner) continue;

      inner.delete(rootUri);
      if (inner.size === 0) this.contribBySourceUri.delete(oldSource);
    }

    for (const [sourceUri, diags] of groupedBySourceUri.entries()) {
      const inner = this.contribBySourceUri.get(sourceUri) ?? new Map<string, Diagnostic[]>();
      inner.set(rootUri, diags);
      this.contribBySourceUri.set(sourceUri, inner);
    }

    for (const sourceUri of affectedSources) {
      const inner = this.contribBySourceUri.get(sourceUri);
      const merged: Diagnostic[] = inner ? ([] as Diagnostic[]).concat(...inner.values()) : [];
      this.connection.sendDiagnostics({ uri: sourceUri, diagnostics: merged });
    }

    this.sourcesByRootUri.set(rootUri, nextSources);
  }

  publishResults(
    rootUri: string,
    rootFsPath: string | undefined,
    findings: ValidatorFinding[],
    meta?: DocumentMeta | null,
  ) {
    const grouped = groupDiagnosticsBySource(rootUri, rootFsPath, findings);
    this.setRootDiagnostics(rootUri, grouped);

    this.connection.sendNotification("amv/publishFindings", { rootUri, findings, meta });
    this.connection.console.log(`${LOG_PREFIX} publishFindings root=${rootUri} count=${findings.length}`);
  }

  clearResults(rootUri: string) {
    this.setRootDiagnostics(rootUri, new Map());
    this.connection.sendNotification("amv/publishFindings", {
      rootUri,
      findings: [] as ValidatorFinding[],
      meta: null,
    });
    this.connection.console.log(`${LOG_PREFIX} publishFindings root=${rootUri} count=0 (cleared)`);
  }
}
