import * as fs from "fs";
import * as path from "path";
import { createRequire } from "module";
import { pathToFileURL } from "url";

import { isRecord, withDefaultExport } from "./valueUtils";

export type ValidatorApi = {
  validateFile: (
    filePath: string,
    ruleset?: string,
    ignoreOverrides?: boolean,
    quiet?: boolean,
    options?: unknown,
  ) => Promise<unknown>;
  getRuleUrl?: (code: string) => string;
};

export type AmvApi = {
  validateText?: (
    inputText: string,
    ruleset?: string,
    ignoreOverrides?: boolean,
    fileExtension?: string,
    quiet?: boolean,
    options?: unknown,
  ) => Promise<unknown>;
  getRuleUrl?: (code: string) => string;
  getRulesetMetadata?: (ruleset: string) => unknown;
  getAvailableRulesets?: () => string[] | Promise<string[]>;
};

function asValidatorApi(value: unknown): ValidatorApi | null {
  const direct = isRecord(value) ? value : null;
  const fromDefault = withDefaultExport(value);
  const candidate = isRecord(fromDefault) ? fromDefault : direct;

  if (!candidate || typeof candidate.validateFile !== "function") return null;
  return candidate as ValidatorApi;
}

function asAmvApi(value: unknown): AmvApi | null {
  const direct = isRecord(value) ? value : null;
  const fromDefault = withDefaultExport(value);
  const candidate = isRecord(fromDefault) ? fromDefault : direct;

  if (!candidate || typeof candidate.validateText !== "function") return null;
  return candidate as AmvApi;
}

function normalizePathForCompare(p: string): string {
  return path.resolve(p);
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.promises.access(p, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export async function findPackageJsonCandidates(
  workspaceRoot: string | undefined,
  documentFsPath?: string,
): Promise<string[]> {
  if (!workspaceRoot) return [];

  const root = normalizePathForCompare(workspaceRoot);
  const candidates: string[] = [];
  const seen = new Set<string>();

  const pushCandidate = (pkgJsonPath: string) => {
    const normalized = normalizePathForCompare(pkgJsonPath);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      candidates.push(normalized);
    }
  };

  if (documentFsPath) {
    let currentDir = normalizePathForCompare(path.dirname(documentFsPath));

    while (currentDir.startsWith(root)) {
      pushCandidate(path.join(currentDir, "package.json"));

      if (currentDir === root) break;

      const parentDir = path.dirname(currentDir);
      if (parentDir === currentDir) break;
      currentDir = parentDir;
    }
  }

  pushCandidate(path.join(root, "package.json"));

  const existing: string[] = [];
  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      existing.push(candidate);
    }
  }

  return existing;
}

export async function loadModuleWithRequireOrImport(
  req: ReturnType<typeof createRequire>,
  candidate: string,
): Promise<unknown> {
  try {
    return req(candidate);
  } catch {
    // ignore
  }

  try {
    const resolved = req.resolve(candidate);
    return await import(pathToFileURL(resolved).href);
  } catch {
    // ignore
  }

  return null;
}

const validatorApiCache = new Map<string, Promise<ValidatorApi | null>>();

export async function loadValidatorApi(
  workspaceRoot: string | undefined,
  pkgName: string,
  documentFsPath?: string,
): Promise<ValidatorApi | null> {
  if (!workspaceRoot) return null;

  const key = `${workspaceRoot}::${documentFsPath ?? ""}::${pkgName}`;
  const cached = validatorApiCache.get(key);
  if (cached) return cached;

  const p = (async () => {
    try {
      const packageJsonCandidates = await findPackageJsonCandidates(workspaceRoot, documentFsPath);

      for (const packageJsonPath of packageJsonCandidates) {
        try {
          const req = createRequire(packageJsonPath);

          try {
            const entry = req.resolve(pkgName);
            const mod = await import(pathToFileURL(entry).href);
            const api = asValidatorApi(mod);
            if (api) {
              return api;
            }
          } catch {
            const api = asValidatorApi(req(pkgName));
            if (api) {
              return api;
            }
          }
        } catch {
          // try next candidate
        }
      }

      return null;
    } catch {
      return null;
    }
  })();

  validatorApiCache.set(key, p);
  return p;
}

const apiCache = new Map<string, Promise<AmvApi | null>>();

export async function loadAmvApi(
  workspaceRoot: string | undefined,
  pkgName: string,
  documentFsPath?: string,
): Promise<AmvApi | null> {
  if (!workspaceRoot) return null;

  const key = `${workspaceRoot}::${documentFsPath ?? ""}::${pkgName}`;
  const cached = apiCache.get(key);
  if (cached) return cached;

  const p = (async () => {
    try {
      const packageJsonCandidates = await findPackageJsonCandidates(workspaceRoot, documentFsPath);

      for (const packageJsonPath of packageJsonCandidates) {
        try {
          const req = createRequire(packageJsonPath);

          try {
            const api = asAmvApi(req(pkgName));
            if (api?.validateText) {
              return api;
            }
          } catch {
            const entry = req.resolve(pkgName);
            const api = asAmvApi(await import(pathToFileURL(entry).href));
            if (api?.validateText) {
              return api;
            }
          }
        } catch {
          // try next candidate
        }
      }

      return null;
    } catch {
      return null;
    }
  })();

  apiCache.set(key, p);
  return p;
}
