import * as vscode from "vscode";
import * as path from "path";
import { ValidatorFinding, DocumentMeta } from "../../../shared/src/types";

export type UiSeverity = "error" | "warn" | "info" | "hint";

export interface UiIssue {
  id: string;
  rootUri: string;
  sourceUri: string;
  code: string;
  message: string;
  severity: UiSeverity;
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
  suggestion?: { title?: string; replacementText: string; range?: UiIssue["range"] };
  documentationUrl?: string;
}

function normalizeSourceToUri(source: string, fallbackRootUri: string): string {
  if (!source) return fallbackRootUri;
  if (source.startsWith("file:") || source.startsWith("untitled:")) return source;
  if (path.isAbsolute(source)) return vscode.Uri.file(source).toString();
  try {
    return vscode.Uri.parse(source).toString();
  } catch {
    return fallbackRootUri;
  }
}

function mapSeverity(s: string): UiSeverity {
  const v = (s || "").toLowerCase();
  if (v === "error") return "error";
  if (v === "warn" || v === "warning") return "warn";
  if (v === "info" || v === "information") return "info";
  return "hint";
}

export class IssuesStore {
  private byRoot = new Map<string, UiIssue[]>();
  private metaByRoot = new Map<string, DocumentMeta>();

  private _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  setRoot(rootUri: string, findings: ValidatorFinding[], meta?: DocumentMeta | null) {
    const issues: UiIssue[] = findings.map((f, idx) => {
      const sourceUri = normalizeSourceToUri(f.source, rootUri);
      const id = `${rootUri}::${sourceUri}::${f.code}::${f.range.start.line}:${f.range.start.character}::${idx}`;

      return {
        id,
        rootUri,
        sourceUri,
        code: String(f.code ?? "unknown"),
        message: String(f.message ?? ""),
        severity: mapSeverity(String(f.severity ?? "warn")),
        range: f.range,
        suggestion: f.suggestion,
        documentationUrl: f.documentationUrl,
      };
    });

    this.byRoot.set(rootUri, issues);

    if (meta === null) this.metaByRoot.delete(rootUri);
    else if (meta) this.metaByRoot.set(rootUri, meta);

    this._onDidChange.fire();
  }

  deleteRoot(rootUri: string) {
    this.byRoot.delete(rootUri);
    this.metaByRoot.delete(rootUri);
    this._onDidChange.fire();
  }

  getMeta(rootUri: string): DocumentMeta | undefined {
    return this.metaByRoot.get(rootUri);
  }

  getIssuesForRoot(rootUri: string): UiIssue[] {
    return this.byRoot.get(rootUri) ?? [];
  }

  getRootUris(): string[] {
    return [...this.byRoot.keys()];
  }

  getAllIssues(): UiIssue[] {
    const out: UiIssue[] = [];
    for (const list of this.byRoot.values()) out.push(...list);
    return out;
  }
}
