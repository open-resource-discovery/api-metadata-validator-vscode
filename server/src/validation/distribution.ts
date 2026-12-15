import * as fs from "fs";
import * as path from "path";

import type { AmvSettings, ValidatorFinding } from "../../../shared/src/types";
import { PRODUCT_NAME } from "../constants";

export type EffectiveDistribution = "internal" | "public";

const distributionCache = new Map<string, Promise<EffectiveDistribution>>();

export function clearDistributionCache() {
  distributionCache.clear();
}

function stripQuotes(s: string): string {
  const v = (s ?? "").trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

export async function getEffectiveDistribution(
  settings: AmvSettings,
  workspaceRoot: string | undefined,
): Promise<EffectiveDistribution> {
  const mode = settings.validator?.distribution ?? "auto";
  if (mode === "internal") return "internal";
  if (mode === "public") return "public";

  if (!workspaceRoot) return "public";

  const cached = distributionCache.get(workspaceRoot);
  if (cached) return cached;

  const p = (async () => {
    try {
      const npmrcPath = path.join(workspaceRoot, ".npmrc");
      const npmrc = await fs.promises.readFile(npmrcPath, "utf8");

      const internalRegistry = stripQuotes(settings.validator?.internalRegistry ?? "");
      const hit = internalRegistry !== "" && npmrc.includes(internalRegistry);

      return hit ? "internal" : "public";
    } catch {
      return "public";
    }
  })();

  distributionCache.set(workspaceRoot, p);
  return p;
}

export function buildAttemptedValidatorHints(settings: AmvSettings, workspaceRoot: string | undefined): string[] {
  const attempted: string[] = [];
  const override = settings.validator?.command;
  if (override) attempted.push(`override:${override}`);

  const candidates = settings.validator?.candidates ?? [];
  if (workspaceRoot) {
    for (const c of candidates) attempted.push(path.join(workspaceRoot, "node_modules", ".bin", c));
  }
  for (const c of candidates) attempted.push(`PATH:${c}`);

  return attempted;
}

export function validatorNotFoundFinding(params: {
  uri: string;
  distribution: EffectiveDistribution;
  settings: AmvSettings;
  workspaceRoot: string | undefined;
  attempted?: string[];
}): ValidatorFinding {
  const { validator } = params.settings;
  const internal = params.distribution === "internal";
  const packageName =
    (internal ? validator?.internalPackage : validator?.publicPackage) ?? "@sap/api-metadata-validator";
  const registry = internal && validator?.internalRegistry?.trim();

  const attempted = params.attempted?.length ? ` Attempted: ${params.attempted.join(", ")}` : "";

  const hint = `Install ${packageName} in this workspace from ${registry || "a registry you have access to"}, or set amv.validator.command to your validator executable.`;

  return {
    code: "amv-validator-not-found",
    severity: "warn",
    source: params.uri,
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
    message: `${PRODUCT_NAME} not found. ${hint}${attempted}`,
  };
}
