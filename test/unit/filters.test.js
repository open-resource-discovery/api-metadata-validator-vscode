const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { shouldValidate } = requireDist("server", "validation", "filters.js");

function baseSettings(overrides = {}) {
  return {
    enable: true,
    run: "onType",
    validateLanguages: ["yaml", "json", "jsonc", "graphql", "xml"],
    validateFiles: ["**/*.yaml", "**/*.yml", "**/*.json", "**/*.jsonc", "!**/node_modules/**"],
    rulesetFile: "sap:core:v1",
    ruleset: { autoDiscover: true, candidates: [] },
    dependencies: { enable: true },
    maxProblems: 500,
    validator: {
      preferWorkspace: true,
      command: null,
      candidates: ["api-metadata-validator"],
      args: ["--format", "json", "${file}"],
      mode: "tempFile",
      distribution: "auto",
    },
    ...overrides,
  };
}

suite("validation filters", () => {
  test("allows enabled supported language and matching file glob", () => {
    assert.strictEqual(shouldValidate(baseSettings(), "yaml", "/repo/apis/openapi.yaml", "/repo"), true);
  });

  test("blocks validation when extension is disabled", () => {
    assert.strictEqual(
      shouldValidate(baseSettings({ enable: false }), "yaml", "/repo/apis/openapi.yaml", "/repo"),
      false,
    );
  });

  test("blocks languages that are not configured", () => {
    assert.strictEqual(shouldValidate(baseSettings(), "typescript", "/repo/src/app.ts", "/repo"), false);
  });

  test("blocks files excluded by negative globs", () => {
    assert.strictEqual(shouldValidate(baseSettings(), "json", "/repo/node_modules/pkg/openapi.json", "/repo"), false);
  });

  test("blocks files that do not match positive globs", () => {
    assert.strictEqual(shouldValidate(baseSettings(), "xml", "/repo/service.edmx", "/repo"), false);
  });

  test("allows validation without fsPath after language check", () => {
    assert.strictEqual(shouldValidate(baseSettings(), "yaml", undefined, "/repo"), true);
  });

  test("allows all files when validateFiles is empty", () => {
    assert.strictEqual(
      shouldValidate(baseSettings({ validateFiles: [] }), "yaml", "/repo/anything.txt", "/repo"),
      true,
    );
  });
});
