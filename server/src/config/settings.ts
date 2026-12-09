import { Connection } from "vscode-languageserver/node";
import { AmvSettings } from "../../../shared/src/types";

const DEFAULTS: AmvSettings = {
  enable: true,
  run: "onType",
  validateLanguages: ["yaml", "json", "jsonc", "graphql", "xml"],
  validateFiles: [
    "**/*.yaml",
    "**/*.yml",
    "**/*.json",
    "**/*.jsonc",
    "**/*.graphql",
    "**/*.gql",
    "**/*.graphqls",
    "**/*.edmx",
    "!**/node_modules/**",
    "!**/.amv-vscode-tmp-*",
  ],
  rulesetFile: "sap:core:v1",
  ruleset: {
    autoDiscover: true,
    candidates: [
      // AMV-ish
      ".amvrc",
      ".amvrc.json",
      ".amvrc.yaml",
      ".amvrc.yml",
      ".amv.json",
      ".amv.yaml",
      ".amv.yml",
      "amv.config.js",
      // metadata validator-ish
      ".metadata-validator.json",
      ".metadata-validator.yaml",
      ".metadata-validator.yml",
      // Spectral (useful fallback)
      ".spectral.yaml",
      ".spectral.yml",
      ".spectral.json",
      ".spectral.js",
      ".spectral.cjs",
    ],
  },
  dependencies: {
    enable: true,
  },
  maxProblems: 500,
  validator: {
    preferWorkspace: true,
    command: null,
    candidates: ["api-metadata-validator", "metadata-validator", "amv", "spectral"],
    args: ["--format", "json", "${file}"],
    mode: "tempFile",
    distribution: "auto",
    internalRegistry: "",
    internalPackage: "@sap/api-metadata-validator",
    publicPackage: "@sap/api-metadata-validator",
    failSeverity: "error",
    ignoreOverrides: false,
    quiet: false,
  },
};

export async function getSettings(connection: Connection, scopeUri: string): Promise<AmvSettings> {
  const cfg = await connection.workspace.getConfiguration({ scopeUri, section: "amv" }).catch(() => ({}));
  return deepMerge(DEFAULTS, cfg as Partial<AmvSettings>);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepMerge<T>(base: T, patch: Partial<T>): T {
  const out: Record<string, unknown> = isObjectRecord(base) ? { ...base } : {};

  for (const [k, v] of Object.entries(patch ?? {})) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const current = isObjectRecord(out[k]) ? out[k] : {};
      out[k] = deepMerge(current, v as Record<string, unknown>);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }

  return out as T;
}
