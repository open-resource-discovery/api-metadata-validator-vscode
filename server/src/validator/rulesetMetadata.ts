import * as path from "path";
import { createRequire } from "module";

import type { AmvSettings, RulesetMetadataPayload } from "../../../shared/src/types";
import type { AmvApi } from "./moduleLoader";
import { findPackageJsonCandidates, loadAmvApi, loadModuleWithRequireOrImport } from "./moduleLoader";
import { mapSeverity } from "./findings";
import { asNum, getField, isRecord, toOptionalScalarString } from "./valueUtils";

type RulesetConstructor = new (definition: unknown) => { rules?: unknown };
type RulesetFormatsMap = Record<string, string[] | undefined>;

const rulesetFormatsCache = new Map<string, Promise<RulesetFormatsMap>>();

function getRulesetFormatToken(item: unknown): string | null {
  if (typeof item === "string") {
    const value = item.trim();
    return value || null;
  }

  if (typeof item === "function") {
    const formatFn = item as { displayName?: unknown; name?: unknown };

    if (typeof formatFn.displayName === "string" && formatFn.displayName.trim()) {
      return formatFn.displayName.trim();
    }

    if (typeof formatFn.name === "string" && formatFn.name.trim()) {
      return formatFn.name.trim();
    }

    return null;
  }

  if (item && typeof item === "object") {
    const formatLike = item as {
      displayName?: unknown;
      name?: unknown;
      value?: unknown;
      key?: unknown;
      id?: unknown;
      toJSON?: () => unknown;
    };

    if (typeof formatLike.displayName === "string" && formatLike.displayName.trim()) {
      return formatLike.displayName.trim();
    }

    if (typeof formatLike.name === "string" && formatLike.name.trim()) {
      return formatLike.name.trim();
    }

    if (typeof formatLike.value === "string" && formatLike.value.trim()) {
      return formatLike.value.trim();
    }

    if (typeof formatLike.key === "string" && formatLike.key.trim()) {
      return formatLike.key.trim();
    }

    if (typeof formatLike.id === "string" && formatLike.id.trim()) {
      return formatLike.id.trim();
    }

    try {
      const jsonValue = formatLike.toJSON?.();
      if (typeof jsonValue === "string" && jsonValue.trim()) {
        return jsonValue.trim();
      }
    } catch {
      // ignore
    }
  }

  return null;
}

function normalizeRulesetFormats(value: unknown): string[] | undefined {
  const items =
    value instanceof Set ? Array.from(value) : Array.isArray(value) ? value : value != null ? [value] : null;

  if (!items || items.length === 0) return undefined;

  const formats = items.map((item) => getRulesetFormatToken(item)).filter((item): item is string => !!item);

  return formats.length > 0 ? Array.from(new Set(formats)) : undefined;
}

async function loadRulesetFormats(params: {
  workspaceRoot?: string;
  pkgName: string;
  documentFsPath?: string;
  ruleset: string;
}): Promise<RulesetFormatsMap> {
  const { workspaceRoot, pkgName, documentFsPath, ruleset } = params;

  if (!workspaceRoot) return {};

  const key = `${workspaceRoot}::${documentFsPath ?? ""}::${pkgName}::${ruleset}`;
  const cached = rulesetFormatsCache.get(key);
  if (cached) return cached;

  const p = (async () => {
    try {
      const packageJsonCandidates = await findPackageJsonCandidates(workspaceRoot, documentFsPath);

      for (const packageJsonPath of packageJsonCandidates) {
        try {
          const req = createRequire(packageJsonPath);
          const entry = req.resolve(pkgName);
          const entryDir = path.dirname(entry);

          const spectralCoreModule = await loadModuleWithRequireOrImport(req, "@stoplight/spectral-core");
          const spectralCoreDefault = getField(spectralCoreModule, "default");
          const rulesetCtorRaw = getField(spectralCoreModule, "Ruleset") ?? getField(spectralCoreDefault, "Ruleset");
          const RulesetCtor = typeof rulesetCtorRaw === "function" ? (rulesetCtorRaw as RulesetConstructor) : undefined;

          if (typeof RulesetCtor !== "function") continue;

          const rawRulesetsModule =
            (await loadModuleWithRequireOrImport(req, path.join(entryDir, "rulesets"))) ??
            (await loadModuleWithRequireOrImport(req, path.join(entryDir, "..", "rulesets"))) ??
            (await loadModuleWithRequireOrImport(req, path.join(entryDir, "src", "rulesets"))) ??
            (await loadModuleWithRequireOrImport(req, path.join(entryDir, "..", "src", "rulesets")));

          const rawRulesets = getField(rawRulesetsModule, "default") ?? rawRulesetsModule;
          const rawRulesetDefinition = isRecord(rawRulesets) ? rawRulesets[ruleset] : undefined;

          if (!rawRulesetDefinition) continue;

          const resolvedRuleset = new RulesetCtor(rawRulesetDefinition);
          const resolvedRules =
            resolvedRuleset?.rules && typeof resolvedRuleset.rules === "object" ? resolvedRuleset.rules : {};

          const ownRules =
            rawRulesetDefinition &&
            typeof rawRulesetDefinition === "object" &&
            "rules" in rawRulesetDefinition &&
            rawRulesetDefinition.rules &&
            typeof rawRulesetDefinition.rules === "object"
              ? (rawRulesetDefinition.rules as Record<string, unknown>)
              : {};

          const formatsByRule: RulesetFormatsMap = {};

          for (const [code, rule] of Object.entries(resolvedRules)) {
            const ownFormats = normalizeRulesetFormats((ownRules[code] as { formats?: unknown } | undefined)?.formats);
            const resolvedFormats = normalizeRulesetFormats((rule as { formats?: unknown } | undefined)?.formats);

            formatsByRule[code] = ownFormats ?? resolvedFormats;
          }

          return formatsByRule;
        } catch {
          continue;
        }
      }

      return {};
    } catch {
      return {};
    }
  })();

  rulesetFormatsCache.set(key, p);
  return p;
}

function rulesetMetadataFromAmvResult(
  api: AmvApi,
  ruleset: string,
  result: unknown,
  formatsByRule: RulesetFormatsMap = {},
): RulesetMetadataPayload {
  const rawRules = getField(result, "rules");
  const rawRulesRecord = isRecord(rawRules) ? rawRules : {};
  const rulesetUrl = toOptionalScalarString(getField(result, "url"));

  return {
    ruleset,
    rulesetUrl,
    rules: Object.entries(rawRulesRecord).map(([code, rule]) => {
      const r = isRecord(rule) ? rule : {};
      const ruleUrl = getField(r, "url");
      const documentationUrl =
        ruleUrl != null
          ? toOptionalScalarString(ruleUrl)
          : typeof api.getRuleUrl === "function"
            ? toOptionalScalarString(api.getRuleUrl(code))
            : undefined;

      return {
        code,
        severity: mapSeverity(getField(r, "severity")),
        weight: asNum(getField(r, "weight"), 0),
        description: toOptionalScalarString(getField(r, "description")) ?? null,
        remedy: toOptionalScalarString(getField(r, "remedy")) ?? null,
        documentationUrl,
        formats: normalizeRulesetFormats(getField(r, "formats")) ?? formatsByRule[code],
      };
    }),
  };
}

export async function loadRulesetMetadata(params: {
  settings: AmvSettings;
  workspaceRoot?: string;
  documentFsPath?: string;
  ruleset: string;
}): Promise<RulesetMetadataPayload | null> {
  const { settings, workspaceRoot, documentFsPath, ruleset } = params;

  if (!workspaceRoot || !ruleset.trim()) return null;

  const pkgName =
    settings.validator.internalPackage ?? settings.validator.publicPackage ?? "@sap/api-metadata-validator";

  const api = await loadAmvApi(workspaceRoot, pkgName, documentFsPath);
  if (!api?.getRulesetMetadata) return null;

  try {
    const [result, formatsByRule, available] = await Promise.all([
      Promise.resolve(api.getRulesetMetadata(ruleset)),
      loadRulesetFormats({
        workspaceRoot,
        pkgName,
        documentFsPath,
        ruleset,
      }),
      Promise.resolve()
        .then(() => api.getAvailableRulesets?.())
        .catch(() => undefined),
    ]);

    const payload = rulesetMetadataFromAmvResult(api, ruleset, result, formatsByRule);
    if (Array.isArray(available)) {
      payload.availableRulesets = available.filter((name) => typeof name === "string" && name.trim() !== "");
    }
    return payload;
  } catch {
    return null;
  }
}
