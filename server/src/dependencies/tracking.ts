import { URI } from "vscode-uri";

export type DependentChangeEvent = "open" | "save" | "change";
type DependentValidationReason = "depChange" | "depSave";

function normFsKey(p: string): string {
  return process.platform === "win32" ? p.toLowerCase() : p;
}

export class DependencyTracker {
  private readonly rootKeyToDeps = new Map<string, Set<string>>();
  private readonly depKeyToRoots = new Map<string, Set<string>>();
  private readonly rootKeyToUri = new Map<string, string>();

  constructor(
    private readonly isOpenDocument: (uri: string) => boolean,
    private readonly scheduleValidateUri: (uri: string, reason: DependentValidationReason) => void,
  ) {}

  clearRootDeps(rootFsPath: string) {
    const rootKey = normFsKey(rootFsPath);
    const old = this.rootKeyToDeps.get(rootKey);
    if (!old) return;

    for (const depKey of old) {
      const roots = this.depKeyToRoots.get(depKey);
      if (!roots) continue;

      roots.delete(rootKey);
      if (roots.size === 0) this.depKeyToRoots.delete(depKey);
    }

    this.rootKeyToDeps.delete(rootKey);
  }

  forgetRootTracking(rootFsPath: string) {
    this.clearRootDeps(rootFsPath);
    const rootKey = normFsKey(rootFsPath);
    this.rootKeyToUri.delete(rootKey);
  }

  updateRootDeps(rootFsPath: string, depsFsPaths: string[]) {
    const rootKey = normFsKey(rootFsPath);
    const newDeps = new Set(depsFsPaths.map((p) => normFsKey(p)));
    const oldDeps = this.rootKeyToDeps.get(rootKey) ?? new Set<string>();

    for (const depKey of oldDeps) {
      if (newDeps.has(depKey)) continue;

      const roots = this.depKeyToRoots.get(depKey);
      if (!roots) continue;

      roots.delete(rootKey);
      if (roots.size === 0) this.depKeyToRoots.delete(depKey);
    }

    for (const depKey of newDeps) {
      if (oldDeps.has(depKey)) continue;

      const roots = this.depKeyToRoots.get(depKey) ?? new Set<string>();
      roots.add(rootKey);
      this.depKeyToRoots.set(depKey, roots);
    }

    this.rootKeyToDeps.set(rootKey, newDeps);
    this.rootKeyToUri.set(rootKey, URI.file(rootFsPath).toString());
  }

  triggerDependentRevalidations(changedUri: string, event: DependentChangeEvent) {
    const u = URI.parse(changedUri);
    if (u.scheme !== "file") return;

    const depKey = normFsKey(u.fsPath);
    const roots = this.depKeyToRoots.get(depKey);
    if (!roots || roots.size === 0) return;

    for (const rootKey of roots) {
      const rootUri = this.rootKeyToUri.get(rootKey);
      if (!rootUri) continue;
      if (rootUri === changedUri) continue;
      if (!this.isOpenDocument(rootUri)) continue;

      const reason: DependentValidationReason = event === "change" ? "depChange" : "depSave";
      this.scheduleValidateUri(rootUri, reason);
    }
  }
}
