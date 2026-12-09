const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { requireDist } = require("./helpers/loadDist");
const { createTempWorkspace } = require("./helpers/tempWorkspace");

const { normalizeNamedRulesetValue } = requireDist("server", "validation", "namedRulesets.js");
const { resolveRulesetPath } = requireDist("server", "validator", "rulesetResolver.js");

function settings(overrides = {}) {
  return {
    rulesetFile: "sap:core:v1",
    ruleset: {
      autoDiscover: true,
      candidates: [".amvrc.yaml", ".spectral.yaml"],
    },
    ...overrides,
  };
}

suite("ruleset resolver contracts", () => {
  test("keeps named SAP rulesets unchanged", () => {
    const result = resolveRulesetPath({
      settings: settings({ rulesetFile: "sap:core:v1" }),
      workspaceRoot: "/repo",
      documentFsPath: "/repo/apis/openapi.yaml",
    });

    assert.strictEqual(result, "sap:core:v1");
  });

  test("resolves host profile IDs while preserving ordinary ruleset paths", () => {
    const resolve = (id) => resolveRulesetPath({ settings: settings({ rulesetFile: id }), workspaceRoot: "/repo" });
    assert.strictEqual(resolve("example:agents:v1"), "example:agents:v1");
    assert.strictEqual(resolve("example.lab:api-rules:v10"), "example.lab:api-rules:v10");
    for (const file of ["policies/agent.yml", "example:agents.yml", "profiles/example:agents:v1"]) {
      assert.strictEqual(resolve(file), path.join("/repo", file));
    }
    const winPath = "C:\\policies\\agents.yml";
    assert.strictEqual(resolve(winPath), path.isAbsolute(winPath) ? winPath : path.join("/repo", winPath));
  });

  test("recognizes old path-prefixed profile IDs and preserves explicit config filenames", () => {
    assert.strictEqual(normalizeNamedRulesetValue("/tmp/example:agents:v1"), "example:agents:v1");
    assert.strictEqual(normalizeNamedRulesetValue("C:\\project\\example:agents:v3"), "example:agents:v3");
    for (const value of ["rules/agent.yml", "C:\\project\\rules.json", "rules/example:agents:v1.yaml"]) {
      assert.strictEqual(normalizeNamedRulesetValue(value), value);
    }
  });

  test("returns absolute ruleset path unchanged", () => {
    const absolute = path.resolve("/repo/.amvrc.yaml");

    const result = resolveRulesetPath({
      settings: settings({ rulesetFile: absolute }),
      workspaceRoot: "/repo",
      documentFsPath: "/repo/apis/openapi.yaml",
    });

    assert.strictEqual(result, absolute);
  });

  test("resolves relative explicit ruleset against workspace root", () => {
    const workspaceRoot = createTempWorkspace("amv-ruleset-");

    const result = resolveRulesetPath({
      settings: settings({ rulesetFile: "config/amv.yaml" }),
      workspaceRoot,
      documentFsPath: path.join(workspaceRoot, "apis", "openapi.yaml"),
    });

    assert.strictEqual(result, path.join(workspaceRoot, "config", "amv.yaml"));
  });

  test("resolves relative explicit ruleset against document directory without workspace root", () => {
    const workspaceRoot = createTempWorkspace("amv-ruleset-");
    const documentFsPath = path.join(workspaceRoot, "apis", "openapi.yaml");

    const result = resolveRulesetPath({
      settings: settings({ rulesetFile: "amv.yaml" }),
      documentFsPath,
    });

    assert.strictEqual(result, path.join(path.dirname(documentFsPath), "amv.yaml"));
  });

  test("auto-discovers ruleset config by climbing from document folder to workspace root", () => {
    const workspaceRoot = createTempWorkspace("amv-ruleset-");
    const apiDir = path.join(workspaceRoot, "services", "orders", "apis");
    fs.mkdirSync(apiDir, { recursive: true });

    const discovered = path.join(workspaceRoot, "services", ".amvrc.yaml");
    fs.writeFileSync(discovered, "ruleset: true\n", "utf8");

    const result = resolveRulesetPath({
      settings: settings({ rulesetFile: null }),
      workspaceRoot,
      documentFsPath: path.join(apiDir, "openapi.yaml"),
    });

    assert.strictEqual(result, discovered);
  });

  test("does not auto-discover when disabled", () => {
    const workspaceRoot = createTempWorkspace("amv-ruleset-");
    fs.writeFileSync(path.join(workspaceRoot, ".amvrc.yaml"), "ruleset: true\n", "utf8");

    const result = resolveRulesetPath({
      settings: settings({
        rulesetFile: null,
        ruleset: {
          autoDiscover: false,
          candidates: [".amvrc.yaml"],
        },
      }),
      workspaceRoot,
      documentFsPath: path.join(workspaceRoot, "openapi.yaml"),
    });

    assert.strictEqual(result, "");
  });
});
