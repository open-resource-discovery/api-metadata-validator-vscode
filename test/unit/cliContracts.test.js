const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { requireDist } = require("./helpers/loadDist");

const { buildAmvArgs, buildCliInvocation, createTempValidationFile, sanitizeExtraArgs, substArgs } = requireDist(
  "server",
  "validator",
  "cli.js",
);

function settings(overrides = {}) {
  return {
    validator: {
      failSeverity: "error",
      ignoreOverrides: false,
      quiet: false,
      ...overrides,
    },
  };
}

suite("validator CLI contracts", () => {
  test("substitutes file and ruleset placeholders", () => {
    assert.deepStrictEqual(
      substArgs(["--ruleset", "${ruleset}", "${file}"], {
        file: "/repo/openapi.yaml",
        ruleset: "sap:core:v1",
      }),
      ["--ruleset", "sap:core:v1", "/repo/openapi.yaml"],
    );
  });

  test("sanitizes duplicated AMV flags from extra args", () => {
    const sanitized = sanitizeExtraArgs(
      [
        "--format",
        "json",
        "--ruleset",
        "sap:core:v1",
        "--fail-severity",
        "error",
        "--ignore-overrides",
        "--quiet",
        "--custom",
        "value",
        "/repo/openapi.yaml",
      ],
      "/repo/openapi.yaml",
    );

    assert.deepStrictEqual(sanitized, ["--custom", "value"]);
  });

  test("builds AMV CLI args with deterministic validator options", () => {
    const args = buildAmvArgs({
      settings: settings({
        failSeverity: "warning",
        ignoreOverrides: true,
        quiet: true,
      }),
      file: "/repo/openapi.yaml",
      ruleset: "sap:core:v1",
      extra: ["--custom", "value"],
    });

    assert.deepStrictEqual(args, [
      "--format",
      "json",
      "--ruleset",
      "sap:core:v1",
      "--fail-severity",
      "warning",
      "--ignore-overrides",
      "--quiet",
      "--custom",
      "value",
      "/repo/openapi.yaml",
    ]);
  });

  test("uses node executable for JS validator command invocations", () => {
    const invocation = buildCliInvocation("/repo/scripts/fake-validator.js", ["--format", "json"]);

    assert.strictEqual(invocation.cmd, process.execPath);
    assert.deepStrictEqual(invocation.argv, ["/repo/scripts/fake-validator.js", "--format", "json"]);
  });

  test("keeps non-JS validator command invocations unchanged", () => {
    const invocation = buildCliInvocation("/repo/node_modules/.bin/api-metadata-validator", ["--format", "json"]);

    assert.strictEqual(invocation.cmd, "/repo/node_modules/.bin/api-metadata-validator");
    assert.deepStrictEqual(invocation.argv, ["--format", "json"]);
  });

  test("creates and cleans temporary validation files", () => {
    const temp = createTempValidationFile("openapi: 3.0.0\n", "/repo/openapi.yaml");

    assert.ok(fs.existsSync(temp.filePath));
    assert.strictEqual(path.extname(temp.filePath), ".yaml");
    assert.strictEqual(fs.readFileSync(temp.filePath, "utf8"), "openapi: 3.0.0\n");

    temp.cleanup();

    assert.strictEqual(fs.existsSync(temp.filePath), false);
  });

  test("creates temp file with yaml fallback extension", () => {
    const temp = createTempValidationFile("openapi: 3.0.0\n");

    assert.ok(temp.filePath.startsWith(fs.realpathSync(os.tmpdir())));
    assert.strictEqual(path.extname(temp.filePath), ".yaml");

    temp.cleanup();
  });
});
