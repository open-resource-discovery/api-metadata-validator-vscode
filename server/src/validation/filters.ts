import * as path from "path";
import { Minimatch } from "minimatch";

import type { AmvSettings } from "../../../shared/src/types";
import { toPosix } from "../workspace";

function parseGlobs(globs: string[]): { positives: Minimatch[]; negatives: Minimatch[] } {
  const positives: Minimatch[] = [];
  const negatives: Minimatch[] = [];

  for (const g of globs) {
    if (!g) continue;

    if (g.startsWith("!")) {
      negatives.push(new Minimatch(g.slice(1), { dot: true, matchBase: true }));
    } else {
      positives.push(new Minimatch(g, { dot: true, matchBase: true }));
    }
  }

  return { positives, negatives };
}

export function shouldValidate(
  settings: AmvSettings,
  languageId: string,
  fsPath: string | undefined,
  workspaceRoot: string | undefined,
): boolean {
  if (!settings.enable) return false;

  if (settings.validateLanguages?.length) {
    if (!settings.validateLanguages.includes(languageId)) return false;
  }

  if (!fsPath) return true;

  const globs = settings.validateFiles ?? [];
  if (globs.length === 0) return true;

  const { positives, negatives } = parseGlobs(globs);
  const rel = workspaceRoot ? path.relative(workspaceRoot, fsPath) : fsPath;
  const matchPath = toPosix(rel);

  if (positives.length > 0 && !positives.some((mm) => mm.match(matchPath))) return false;
  if (negatives.some((mm) => mm.match(matchPath))) return false;

  return true;
}
