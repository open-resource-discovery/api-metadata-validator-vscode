import * as vscode from "vscode";
import type { UiIssue, UiSeverity } from "./issuesStore";

type VisibleSeverity = Exclude<UiSeverity, "hint">;

type FilterData = {
  sev: Record<VisibleSeverity, boolean>;
  fixableOnly: boolean;
  query: string;
};

const KEY = "amv.ui.filter";

const DEFAULT: FilterData = {
  sev: { error: true, warn: true, info: true },
  fixableOnly: false,
  query: "",
};

export class FilterState {
  private data: FilterData = structuredClone(DEFAULT);
  private _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  constructor(private readonly memento: vscode.Memento) {}

  async load() {
    const saved = this.memento.get<FilterData>(KEY);
    if (!saved) return;

    const savedSev = saved?.sev ?? {};

    this.data = {
      ...DEFAULT,
      ...saved,
      sev: {
        error: savedSev.error ?? DEFAULT.sev.error,
        warn: savedSev.warn ?? DEFAULT.sev.warn,
        info: savedSev.info ?? DEFAULT.sev.info,
      },
    };
  }

  async save() {
    await this.memento.update(KEY, this.data);
  }

  reset() {
    this.data = structuredClone(DEFAULT);
    this._onDidChange.fire();
    void this.save();
  }

  setSeverities(next: Record<VisibleSeverity, boolean>) {
    this.data.sev = {
      error: !!next.error,
      warn: !!next.warn,
      info: !!next.info,
    };
    this._onDidChange.fire();
    void this.save();
  }

  setFixableOnly(v: boolean) {
    this.data.fixableOnly = v;
    this._onDidChange.fire();
    void this.save();
  }

  setQuery(q: string) {
    this.data.query = q ?? "";
    this._onDidChange.fire();
    void this.save();
  }

  get severities(): Record<VisibleSeverity, boolean> {
    return this.data.sev;
  }
  get fixableOnly() {
    return this.data.fixableOnly;
  }
  get query() {
    return this.data.query;
  }

  apply(issues: UiIssue[]): UiIssue[] {
    const sev = this.data.sev;
    const q = (this.data.query ?? "").trim().toLowerCase();
    const fixOnly = this.data.fixableOnly;

    return issues.filter((i) => {
      if (i.severity === "hint") return false;
      if (!sev[i.severity as VisibleSeverity]) return false;
      if (fixOnly && !i.suggestion?.replacementText) return false;

      if (q) {
        const hay = `${i.code} ${i.message} ${i.sourceUri}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }

  summary(): string {
    const sev = this.data.sev;
    const parts: string[] = [];
    parts.push(`E:${sev.error ? "on" : "off"}`);
    parts.push(`W:${sev.warn ? "on" : "off"}`);
    parts.push(`I:${sev.info ? "on" : "off"}`);
    if (this.data.fixableOnly) parts.push("fixable");
    if (this.data.query.trim()) parts.push(`q="${this.data.query.trim()}"`);
    return `Filter: ${parts.join(" ")}`;
  }
}
