/**
 * Regression test: "js-yaml@4" override scoping.
 *
 * The npm override "js-yaml@4": "^4.3.2" must patch only packages that already
 * depend on a v4 range. Packages that depend on js-yaml ^5 must NOT be forced
 * to v4; they carry their own nested js-yaml@5 install and npm must NOT mark
 * those installs as "invalid".
 *
 * Without this test a broad "js-yaml": "^4.3.2" override (no major-scoping)
 * silently poisons v5-consumers: npm installs nested copies and reports them
 * as "invalid", which breaks YAML config loading at runtime.
 */

const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const path = require("node:path");

const { overrides } = require("../../package.json");

suite("js-yaml override regression", () => {
  test("limits the override to js-yaml 4", () => {
    assert.ok(overrides["js-yaml@4"]);
    assert.equal(overrides["js-yaml"], undefined);
  });

  test("Mocha resolves a patched js-yaml 4", () => {
    const fromMocha = createRequire(require.resolve("mocha"));
    const { version } = fromMocha("js-yaml/package.json");
    const [major, minor, patch] = version.split(".").map(Number);
    assert.equal(major, 4);
    assert.ok(minor > 3 || (minor === 3 && patch >= 2), version);
  });

  test("rc-config-loader resolves the js-yaml 5 API", () => {
    const fromLoader = createRequire(require.resolve("rc-config-loader"));
    assert.equal(typeof fromLoader("js-yaml").CORE_SCHEMA.withTags, "function");
  });

  test("rc-config-loader reads YAML configuration", () => {
    const { loadConfigFile } = require("rc-config-loader");
    const fixture = path.join(__dirname, "../fixtures/workspace/openapi.yaml");
    assert.equal(loadConfigFile(fixture).config.openapi, "3.0.0");
  });
});
