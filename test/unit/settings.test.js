const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { getSettings } = requireDist("server", "config", "settings.js");

function fakeConnection(config) {
  return {
    workspace: {
      getConfiguration: async ({ scopeUri, section }) => {
        assert.strictEqual(scopeUri, "file:///repo/openapi.yaml");
        assert.strictEqual(section, "amv");
        return config;
      },
    },
  };
}

suite("settings", () => {
  test("returns stable defaults when workspace config is empty", async () => {
    const settings = await getSettings(fakeConnection({}), "file:///repo/openapi.yaml");

    assert.strictEqual(settings.enable, true);
    assert.strictEqual(settings.run, "onType");
    assert.strictEqual(settings.rulesetFile, "sap:core:v1");
    assert.strictEqual(settings.ruleset.autoDiscover, true);
    assert.strictEqual(settings.dependencies.enable, true);
    assert.strictEqual(settings.maxProblems, 500);
    assert.strictEqual(settings.validator.preferWorkspace, true);
    assert.strictEqual(settings.validator.mode, "tempFile");
    assert.deepStrictEqual(settings.validator.candidates, [
      "api-metadata-validator",
      "metadata-validator",
      "amv",
      "spectral",
    ]);
    assert.deepStrictEqual(settings.validator.args, ["--format", "json", "${file}"]);
  });

  test("deep merges nested workspace overrides without dropping defaults", async () => {
    const settings = await getSettings(
      fakeConnection({
        run: "manual",
        dependencies: { enable: false },
        validator: {
          mode: "file",
          command: "/bin/fake-validator",
        },
      }),
      "file:///repo/openapi.yaml",
    );

    assert.strictEqual(settings.run, "manual");
    assert.strictEqual(settings.dependencies.enable, false);
    assert.strictEqual(settings.validator.mode, "file");
    assert.strictEqual(settings.validator.command, "/bin/fake-validator");

    assert.strictEqual(settings.enable, true);
    assert.strictEqual(settings.rulesetFile, "sap:core:v1");
    assert.strictEqual(settings.validator.preferWorkspace, true);
    assert.deepStrictEqual(settings.validator.args, ["--format", "json", "${file}"]);
  });

  test("keeps explicit null rulesetFile override", async () => {
    const settings = await getSettings(fakeConnection({ rulesetFile: null }), "file:///repo/openapi.yaml");

    assert.strictEqual(settings.rulesetFile, null);
  });

  test("falls back to defaults when configuration request fails", async () => {
    const connection = {
      workspace: {
        getConfiguration: async () => {
          throw new Error("configuration unavailable");
        },
      },
    };

    const settings = await getSettings(connection, "file:///repo/openapi.yaml");

    assert.strictEqual(settings.enable, true);
    assert.strictEqual(settings.run, "onType");
    assert.strictEqual(settings.rulesetFile, "sap:core:v1");
  });
});
