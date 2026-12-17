import * as fs from "fs";
import * as path from "path";
import { isNamedRuleset } from "../validation/namedRulesets";
import { AmvSettings } from "../../../shared/src/types";

function fileExists(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function isSubPath(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function climbDirectories(startDir: string, stopDir?: string): string[] {
  const dirs: string[] = [];
  let cur = startDir;
  const hasValidStop = !!stopDir && (stopDir === startDir || isSubPath(stopDir, startDir));

  while (true) {
    dirs.push(cur);

    if (hasValidStop && stopDir && cur === stopDir) break;

    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }

  return dirs;
}

/**
 * Resolves a ruleset/config file path.
 * Precedence:
 *  1) settings.rulesetFile
 *  2) auto-discovery
 */
export function resolveRulesetPath(params: {
  settings: AmvSettings;
  workspaceRoot?: string;
  documentFsPath?: string;
}): string {
  const { settings, workspaceRoot, documentFsPath } = params;

  // Explicit setting wins.
  if (settings.rulesetFile) {
    const id = settings.rulesetFile.trim();
    // Preserve legacy sap: identifiers and accept versioned IDs from installed hosts.
    if (id.startsWith("sap:") || isNamedRuleset(id)) return id;

    if (path.isAbsolute(settings.rulesetFile)) return settings.rulesetFile;

    if (workspaceRoot) return path.join(workspaceRoot, settings.rulesetFile);

    if (documentFsPath) return path.join(path.dirname(documentFsPath), settings.rulesetFile);

    return settings.rulesetFile;
  }

  if (!settings.ruleset?.autoDiscover) return "";

  const candidates = settings.ruleset?.candidates ?? [];
  if (candidates.length === 0) return "";

  const startDir = documentFsPath ? path.dirname(documentFsPath) : workspaceRoot;
  if (!startDir) return "";

  const stopDir = workspaceRoot;
  const dirs = climbDirectories(startDir, stopDir);

  for (const dir of dirs) {
    for (const name of candidates) {
      const full = path.join(dir, name);
      if (fileExists(full)) {
        return full;
      }
    }
  }

  return "";
}
