/**
 * Regression test: "js-yaml@4" override scoping.
 *
 * The npm override "js-yaml@4": "^4.3.2" must patch only packages that already
 * depend on a v4 range. Packages that depend on js-yaml ^5 must NOT be forced
 * to v4; they must continue to resolve js-yaml v5 (either hoisted or nested).
 *
 * Without this test a broad "js-yaml": "^4.3.2" override (no major-scoping)
 * silently poisons v5-consumers: npm installs nested copies and reports them
 * as "invalid", which breaks YAML config loading at runtime.
 *
 * Topology with @sap/api-metadata-validator@1.0.0 (js-yaml ^5 consumer):
 * - node_modules/js-yaml → v5 (hoisted from AMV 1.0.0, the dominant v5 consumer)
 * - v4 consumers (eslint, mocha, vscode/test-cli) get their own nested copies at v4
 * - no package gets an "invalid" nested install
 */

const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");

const PROJECT_ROOT = path.join(__dirname, "..", "..");

function resolvedVersion(relPath) {
  return require(path.join(PROJECT_ROOT, relPath, "package.json")).version;
}

function parseMajor(version) {
  return Number(version.split(".")[0]);
}

suite("js-yaml override regression", () => {
  test("top-level js-yaml is v5 (hoisted from AMV 1.0.0, the dominant ^5 consumer)", () => {
    const version = resolvedVersion("node_modules/js-yaml");
    const major = parseMajor(version);
    assert.strictEqual(major, 5, `Expected js-yaml@5 at top level (hoisted from AMV 1.0.0), got ${version}`);
  });

  test("v4 consumers get nested js-yaml@4 satisfying ^4.3.2 (not forced to v5)", () => {
    // Representative v4 consumers that the override must patch correctly.
    // Any of these paths existing confirms the override is working without poisoning v5 consumers.
    const v4Paths = [
      "node_modules/@eslint/eslintrc/node_modules/js-yaml",
      "node_modules/mocha/node_modules/js-yaml",
      "node_modules/@vscode/test-cli/node_modules/js-yaml",
    ];
    let checkedAtLeastOne = false;
    for (const relPath of v4Paths) {
      const absPath = path.join(PROJECT_ROOT, relPath, "package.json");
      if (fs.existsSync(absPath)) {
        const version = require(absPath).version;
        const [major, minor, patch] = version.split(".").map(Number);
        assert.strictEqual(major, 4, `Expected nested js-yaml@4 at ${relPath}, got ${version}`);
        assert.ok(minor > 3 || (minor === 3 && patch >= 2), `Expected js-yaml >= 4.3.2 at ${relPath}, got ${version}`);
        checkedAtLeastOne = true;
      }
    }
    assert.ok(checkedAtLeastOne, "No known v4 consumer paths found — verify lockfile topology");
  });

  test("@sap/api-metadata-validator resolves js-yaml v5 (no nested v4 install)", () => {
    // AMV 1.0.0 depends on js-yaml ^5; it must resolve to v5 (hoisted), never to v4.
    // If a nested js-yaml exists under AMV it must also be v5.
    const nestedPath = path.join(
      PROJECT_ROOT,
      "node_modules/@sap/api-metadata-validator/node_modules/js-yaml/package.json",
    );
    if (fs.existsSync(nestedPath)) {
      const version = require(nestedPath).version;
      assert.strictEqual(
        parseMajor(version),
        5,
        `AMV's nested js-yaml must be v5, got ${version} — override may be too broad`,
      );
    } else {
      // No nested copy means AMV resolves the hoisted top-level js-yaml@5 — correct.
      const topVersion = resolvedVersion("node_modules/js-yaml");
      assert.strictEqual(parseMajor(topVersion), 5, `AMV resolves hoisted js-yaml; expected v5, got ${topVersion}`);
    }
  });

  test("package.json override key uses major-scoped form 'js-yaml@4'", () => {
    const pkg = require(path.join(PROJECT_ROOT, "package.json"));
    const overrides = pkg.overrides ?? {};
    assert.ok("js-yaml@4" in overrides, "Expected 'js-yaml@4' (major-scoped) in overrides, not bare 'js-yaml'");
    assert.ok(
      !("js-yaml" in overrides) || typeof overrides["js-yaml"] !== "string",
      "Bare 'js-yaml' override key must not exist as a plain string — it would suppress v5 consumers",
    );
  });
});
