const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { URI } = require("vscode-uri");

const { requireDist } = require("./helpers/loadDist");
const { createTempWorkspace } = require("./helpers/tempWorkspace");

const { scanRefDependencies } = requireDist("server", "dependencies", "dependencyScanner.js");
const { DependencyTracker } = requireDist("server", "dependencies", "tracking.js");
const { buildMeta } = requireDist("server", "meta", "documentMeta.js");
const { buildAttemptedValidatorHints, clearDistributionCache, getEffectiveDistribution, validatorNotFoundFinding } =
  requireDist("server", "validation", "distribution.js");
const { normalizeNamedRulesetValue } = requireDist("server", "validation", "namedRulesets.js");

function settings(overrides = {}) {
  return {
    enable: true,
    run: "onType",
    validateLanguages: ["yaml", "json", "graphql", "xml"],
    validateFiles: [],
    rulesetFile: "sap:core:v1",
    ruleset: {
      autoDiscover: true,
      candidates: [],
    },
    dependencies: {
      enable: true,
    },
    maxProblems: 500,
    validator: {
      preferWorkspace: true,
      command: null,
      candidates: ["api-metadata-validator", "amv"],
      args: ["--format", "json", "${file}"],
      mode: "tempFile",
      distribution: "auto",
      internalRegistry: "",
      internalPackage: "@sap/api-metadata-validator",
      publicPackage: "@sap/api-metadata-validator",
    },
    ...overrides,
  };
}

function finding(code) {
  return {
    code,
    message: "Message",
    severity: "error",
    source: "/repo/openapi.yaml",
    range: {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 1 },
    },
  };
}

suite("dependencies and metadata contracts", () => {
  test("scans local YAML and JSON refs while ignoring remote and fragment-only refs", () => {
    const root = path.resolve("/repo/apis/openapi.yaml");

    const result = scanRefDependencies(
      `
components:
  schemas:
    Order:
      $ref: "./schemas/order.yaml#/Order"
    Remote:
      $ref: "https://example.test/remote.yaml"
    LocalOnly:
      $ref: "#/components/schemas/Local"
{
  "$ref": "../common/customer.json#/Customer"
}
`,
      root,
    );

    assert.deepStrictEqual(
      result.deps.sort(),
      [path.resolve("/repo/apis/schemas/order.yaml"), path.resolve("/repo/common/customer.json")].sort(),
    );
  });

  test("tracks dependency-to-root relationships and schedules only open roots", () => {
    const scheduled = [];
    const openRoots = new Set();

    const tracker = new DependencyTracker(
      (uri) => openRoots.has(uri),
      (uri, reason) => scheduled.push({ uri, reason }),
    );

    const rootA = path.resolve("/repo/apis/a.yaml");
    const rootB = path.resolve("/repo/apis/b.yaml");
    const dep = path.resolve("/repo/apis/common.yaml");

    const rootAUri = URI.file(rootA).toString();
    const rootBUri = URI.file(rootB).toString();

    tracker.updateRootDeps(rootA, [dep]);
    tracker.updateRootDeps(rootB, [dep]);

    openRoots.add(rootAUri);

    tracker.triggerDependentRevalidations(URI.file(dep).toString(), "change");

    assert.deepStrictEqual(scheduled, [{ uri: rootAUri, reason: "depChange" }]);

    openRoots.add(rootBUri);
    tracker.triggerDependentRevalidations(URI.file(dep).toString(), "save");

    assert.deepStrictEqual(scheduled.slice(1), [
      { uri: rootAUri, reason: "depSave" },
      { uri: rootBUri, reason: "depSave" },
    ]);

    tracker.forgetRootTracking(rootA);
    scheduled.length = 0;
    tracker.triggerDependentRevalidations(URI.file(dep).toString(), "save");

    assert.deepStrictEqual(scheduled, [{ uri: rootBUri, reason: "depSave" }]);
  });

  test("builds metadata from text, findings, settings, and validator", () => {
    const result = buildMeta({
      fsPath: "/repo/openapi.yaml",
      languageId: "yaml",
      text: "openapi: 3.0.0\ninfo:\n  title: API\n  version: 1.0.0\npaths: {}\n",
      settings: settings({ run: "manual" }),
      resolvedRuleset: "sap:core:v1",
      validator: {
        kind: "workspace",
        commandPath: "/repo/node_modules/.bin/api-metadata-validator",
      },
      findings: [],
    });

    assert.deepStrictEqual(result, {
      fileType: "yaml",
      documentType: "openapi3",
      documentTypeLabel: "OpenAPI 3.x",
      policyLevel: "sap:core:v1",
      autoRun: false,
      run: "manual",
      validator: {
        kind: "workspace",
        distribution: "auto",
      },
    });
  });

  test("infers document type from findings when text is not enough", () => {
    const result = buildMeta({
      fsPath: "/repo/metadata.json",
      languageId: "json",
      text: "{}",
      settings: settings(),
      resolvedRuleset: "",
      validator: null,
      findings: [finding("sap-mcp-server-card-schema")],
    });

    assert.strictEqual(result.documentType, "mcpServerCard");
    assert.strictEqual(result.documentTypeLabel, "MCP Server Card");
    assert.strictEqual(result.policyLevel, null);
  });

  test("detects effective distribution from explicit mode and npmrc", async () => {
    const workspaceRoot = createTempWorkspace("amv-meta-");

    clearDistributionCache();

    assert.strictEqual(
      await getEffectiveDistribution(settings({ validator: { distribution: "internal" } }), workspaceRoot),
      "internal",
    );
    assert.strictEqual(
      await getEffectiveDistribution(settings({ validator: { distribution: "public" } }), workspaceRoot),
      "public",
    );
    assert.strictEqual(await getEffectiveDistribution(settings(), undefined), "public");

    fs.writeFileSync(path.join(workspaceRoot, ".npmrc"), "registry=https://registry.npmjs.org\n", "utf8");

    clearDistributionCache();

    // Public registry in .npmrc with default internalRegistry ("") → still "public"
    assert.strictEqual(await getEffectiveDistribution(settings(), workspaceRoot), "public");

    clearDistributionCache();

    // Detection works when internalRegistry is explicitly configured to match
    assert.strictEqual(
      await getEffectiveDistribution(
        settings({ validator: { internalRegistry: "https://registry.npmjs.org" } }),
        workspaceRoot,
      ),
      "internal",
    );
  });

  test("builds attempted validator hints and not-found finding", () => {
    const attempted = buildAttemptedValidatorHints(
      settings({
        validator: {
          command: "/custom/amv",
          candidates: ["api-metadata-validator"],
        },
      }),
      "/repo",
    );

    assert.deepStrictEqual(attempted, [
      "override:/custom/amv",
      path.join("/repo", "node_modules", ".bin", "api-metadata-validator"),
      "PATH:api-metadata-validator",
    ]);

    const missing = validatorNotFoundFinding({
      uri: "file:///repo/openapi.yaml",
      distribution: "public",
      settings: settings(),
      workspaceRoot: "/repo",
      attempted,
    });

    assert.strictEqual(missing.code, "amv-validator-not-found");
    assert.strictEqual(missing.severity, "warn");
    assert.match(missing.message, /@sap\/api-metadata-validator/);
    assert.match(missing.message, /amv\.validator\.command/);
    assert.match(missing.message, /Attempted:/);
  });

  test("normalizes named ruleset values from direct and path-like values", () => {
    assert.strictEqual(normalizeNamedRulesetValue("sap:core:v1"), "sap:core:v1");
    assert.strictEqual(normalizeNamedRulesetValue("rulesets/example:agents:v1"), "example:agents:v1");
    assert.strictEqual(normalizeNamedRulesetValue("custom/ruleset.yaml"), "custom/ruleset.yaml");
    assert.strictEqual(normalizeNamedRulesetValue(null), "");
  });
});
