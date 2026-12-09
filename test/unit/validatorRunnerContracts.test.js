const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { URI } = require("vscode-uri");

const { requireDist } = require("./helpers/loadDist");
const { createTempWorkspace, writeWorkspacePackageJson, writeFakeAmvPackage } = require("./helpers/tempWorkspace");

const { runValidation } = requireDist("server", "validator", "validatorRunner.js");

function writeCliScript(workspaceRoot, source) {
  const scriptPath = path.join(workspaceRoot, "fake-validator.js");
  fs.writeFileSync(scriptPath, source, "utf8");
  return scriptPath;
}

function baseSettings(overrides = {}) {
  return {
    enable: true,
    run: "manual",
    validateLanguages: ["yaml", "json"],
    validateFiles: ["**/*.yaml", "**/*.json"],
    rulesetFile: "sap:core:v1",
    ruleset: {
      autoDiscover: false,
      candidates: [],
    },
    dependencies: {
      enable: false,
    },
    maxProblems: 50,
    validator: {
      distribution: "auto",
      internalRegistry: "",
      internalPackage: "@sap/api-metadata-validator",
      publicPackage: "@sap/api-metadata-validator",
      preferWorkspace: true,
      failSeverity: "error",
      ignoreOverrides: false,
      quiet: false,
      command: null,
      candidates: ["api-metadata-validator"],
      args: ["--format", "json", "${file}"],
      mode: "tempFile",
      ...overrides.validator,
    },
    ...overrides,
  };
}

function validator(commandPath = "/fake/validator") {
  return {
    kind: "override",
    commandPath,
  };
}

function documentParams(workspaceRoot, documentText = "openapi: 3.0.0\n") {
  const documentFsPath = path.join(workspaceRoot, "openapi.yaml");
  fs.writeFileSync(documentFsPath, documentText, "utf8");

  return {
    workspaceRoot,
    documentFsPath,
    documentUri: URI.file(documentFsPath).toString(),
    documentText,
  };
}

suite("validator runner contracts", () => {
  test("uses AMV validateText package API before file or CLI validation", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);
    writeFakeAmvPackage(
      workspaceRoot,
      `
        exports.validateText = async (text, ruleset, ignoreOverrides, extHint, quiet, options) => [
          {
            messages: [
              {
                code: "validate-text-rule",
                message: "validateText was used",
                severity: "error",
                source: "openapi.yaml",
                range: {
                  start: { line: 0, character: 0 },
                  end: { line: 0, character: 1 }
                }
              }
            ]
          }
        ];
      `,
    );

    const params = documentParams(workspaceRoot);

    const findings = await runValidation({
      settings: baseSettings(),
      validator: validator(),
      ...params,
      resolvedRuleset: "sap:core:v1",
    });

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "validate-text-rule");
    assert.strictEqual(findings[0].message, "validateText was used");
  });

  test("caps findings by maxProblems", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);
    writeFakeAmvPackage(
      workspaceRoot,
      `
        exports.validateText = async () => [
          {
            messages: [
              { code: "one", message: "one", severity: "error" },
              { code: "two", message: "two", severity: "error" },
              { code: "three", message: "three", severity: "error" }
            ]
          }
        ];
      `,
    );

    const findings = await runValidation({
      settings: baseSettings({ maxProblems: 2 }),
      validator: validator(),
      ...documentParams(workspaceRoot),
    });

    assert.deepStrictEqual(
      findings.map((finding) => finding.code),
      ["one", "two"],
    );
  });

  test("falls back from failing validateText to validateFile and remaps temp file source", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);
    writeFakeAmvPackage(
      workspaceRoot,
      `
        exports.validateText = async () => {
          throw new Error("validateText unsupported");
        };

        exports.validateFile = async (filePath) => [
          {
            filePath,
            messages: [
              {
                code: "validate-file-rule",
                message: "validateFile was used",
                severity: "error",
                source: filePath,
                range: {
                  start: { line: 0, character: 0 },
                  end: { line: 0, character: 1 }
                }
              }
            ]
          }
        ];
      `,
    );

    const params = documentParams(workspaceRoot);

    const findings = await runValidation({
      settings: baseSettings(),
      validator: validator(),
      ...params,
    });

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "validate-file-rule");
    assert.strictEqual(findings[0].source, params.documentFsPath);
  });

  test("uses validateFile directly in file mode", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);
    writeFakeAmvPackage(
      workspaceRoot,
      `
        exports.validateText = async () => {
          throw new Error("validateText should not be used in file mode");
        };

        exports.validateFile = async (filePath, ruleset) => [
          {
            filePath,
            messages: [
              {
                code: "file-mode-rule",
                message: ruleset,
                severity: "warning"
              }
            ]
          }
        ];
      `,
    );

    const params = documentParams(workspaceRoot);

    const findings = await runValidation({
      settings: baseSettings({
        validator: {
          mode: "file",
        },
      }),
      validator: validator(),
      ...params,
      resolvedRuleset: "sap:core:v1",
    });

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "file-mode-rule");
    assert.strictEqual(findings[0].message, "sap:core:v1");
    assert.strictEqual(findings[0].severity, "warn");
  });

  test("returns execution failure finding when validateFile throws", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);
    writeFakeAmvPackage(
      workspaceRoot,
      `
        exports.validateFile = async () => {
          throw new Error("validator exploded");
        };
      `,
    );

    const params = documentParams(workspaceRoot);

    const findings = await runValidation({
      settings: baseSettings({
        validator: {
          mode: "file",
        },
      }),
      validator: validator(),
      ...params,
    });

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "amv-validator-exec-failed");
    assert.match(findings[0].message, /validator exploded/);
  });

  test("reports an unavailable required package API instead of silently falling back to CLI", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);

    const params = documentParams(workspaceRoot);

    const findings = await runValidation({
      settings: baseSettings({
        rulesetFile: "example:governance:v1",
        validator: {
          packageApiOnlyProfiles: ["example:governance:v1"],
          ai: {
            provider: "openai-compatible",
            model: "gpt-test",
            openAiApiKey: "secret",
            openAiBaseUrl: "https://api.example.test",
          },
        },
      }),
      validator: validator(),
      ...params,
      resolvedRuleset: "example:governance:v1",
    });

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "amv-ai-package-api-unavailable");
  });

  test("falls back to CLI validation when package APIs are unavailable", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);

    const scriptPath = writeCliScript(
      workspaceRoot,
      `
        const filePath = process.argv[process.argv.length - 1];
        console.log(JSON.stringify([
          {
            filePath,
            messages: [
              {
                code: "cli-rule",
                message: "CLI fallback was used",
                severity: "error",
                range: {
                  start: { line: 0, character: 0 },
                  end: { line: 0, character: 1 }
                }
              }
            ]
          }
        ]));
      `,
    );

    const params = documentParams(workspaceRoot);

    const findings = await runValidation({
      settings: baseSettings({
        validator: {
          mode: "file",
          args: ["${file}"],
        },
      }),
      validator: validator(scriptPath),
      ...params,
    });

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "cli-rule");
    assert.strictEqual(findings[0].message, "CLI fallback was used");
  });

  test("always invokes the explicit command even if a workspace validator package is present", async () => {
    const workspaceRoot = createTempWorkspace("amv-command-override-");
    writeWorkspacePackageJson(workspaceRoot);
    writeFakeAmvPackage(workspaceRoot, "exports.validateText = exports.validateFile = async () => ({ messages: [] });");
    const command = writeCliScript(
      workspaceRoot,
      `
      const relativeFile = require("node:path").relative(process.cwd(), process.argv.at(-1));
      process.stdout.write(JSON.stringify([{ path: relativeFile, messages: [{ code: "example-cli-rule", severity: "warning",
        message: process.argv.includes("example:agents:v1") ? "correct profile" : "missing profile" }] }]));
    `,
    );
    for (const mode of ["file", "tempFile"]) {
      const settings = baseSettings();
      settings.validator.command = command;
      settings.validator.mode = mode;
      const result = await runValidation({
        settings,
        validator: validator(command),
        ...documentParams(workspaceRoot),
        resolvedRuleset: "example:agents:v1",
      });
      assert.strictEqual(result[0]?.code, "example-cli-rule");
      assert.strictEqual(result[0]?.message, "correct profile");
      assert.strictEqual(result[0]?.source, documentParams(workspaceRoot).documentFsPath);
    }
  });

  test("returns no-output failure finding for empty CLI output", async () => {
    const workspaceRoot = createTempWorkspace("amv-runner-");
    writeWorkspacePackageJson(workspaceRoot);

    const scriptPath = writeCliScript(
      workspaceRoot,
      `
        process.exit(0);
      `,
    );

    const params = documentParams(workspaceRoot);

    const findings = await runValidation({
      settings: baseSettings({
        validator: {
          mode: "file",
          args: ["${file}"],
        },
      }),
      validator: validator(scriptPath),
      ...params,
    });

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "amv-validator-failed");
  });
});
