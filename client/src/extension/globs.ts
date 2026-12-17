import * as path from "path";
import * as vscode from "vscode";
import { Minimatch } from "minimatch";

export type CompiledGlobs = {
  positives: Minimatch[];
  negatives: Minimatch[];
};

function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

export function compileGlobs(globs: string[]): CompiledGlobs {
  const positives: Minimatch[] = [];
  const negatives: Minimatch[] = [];

  for (const g of globs) {
    if (!g) continue;

    const opts = { dot: true, matchBase: true, nocomment: true };

    if (g.startsWith("!")) negatives.push(new Minimatch(g.slice(1), opts));
    else positives.push(new Minimatch(g, opts));
  }

  return { positives, negatives };
}

export function shouldIncludeByCompiledGlobs(uri: vscode.Uri, compiled: CompiledGlobs): boolean {
  const { positives, negatives } = compiled;

  const fsPath = uri.fsPath;
  const wf = vscode.workspace.getWorkspaceFolder(uri);
  const base = wf?.uri.fsPath;

  const rel = base ? path.relative(base, fsPath) : fsPath;
  const matchPath = toPosix(rel);

  if (positives.length > 0 && !positives.some((mm) => mm.match(matchPath))) return false;
  if (negatives.some((mm) => mm.match(matchPath))) return false;

  return true;
}
