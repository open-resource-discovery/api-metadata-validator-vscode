const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { requireDist } = require("./helpers/loadDist");
const { createTempWorkspace, writeWorkspacePackageJson } = require("./helpers/tempWorkspace");

const { applyAmvSuggestionFixes } = requireDist("server", "agent", "core", "fixEngine.js");

function writeAmvPackage(workspaceRoot) {
  const packageDir = path.join(workspaceRoot, "node_modules", "@sap", "api-metadata-validator");
  fs.mkdirSync(packageDir, { recursive: true });

  fs.writeFileSync(
    path.join(packageDir, "package.json"),
    JSON.stringify(
      {
        name: "@sap/api-metadata-validator",
        version: "1.0.0",
        main: "index.js",
      },
      null,
      2,
    ),
    "utf8",
  );

  fs.writeFileSync(
    path.join(packageDir, "index.js"),
    `
      function message(code, replacementText, start, end) {
        return {
          code,
          message: "Fix " + code,
          severity: "error",
          range: {
            start: { line: 0, character: start },
            end: { line: 0, character: end }
          },
          suggestion: {
            title: "Accept suggestion",
            replacementText,
            range: {
              start: { line: 0, character: start },
              end: { line: 0, character: end }
            }
          }
        };
      }

      exports.validateText = async (text) => {
        const messages = [];

        if (text.includes("OLD")) {
          messages.push(message("replace-old", "NEW", 0, 3));
        }

        if (text.includes("DUP")) {
          messages.push(message("dup-rule", "OK", 4, 7));
          messages.push(message("dup-rule", "OK", 4, 7));
        }

        if (text.includes("OVERLAP")) {
          messages.push(message("overlap-wide", "A", 8, 15));
          messages.push(message("overlap-narrow", "B", 10, 13));
        }

        return [{ messages }];
      };

      exports.getRuleUrl = (code) => "https://example.test/" + code;
    `,
    "utf8",
  );
}

suite("fix engine contracts", () => {
  test("applies suggestion fixes to inline text and revalidates updated text", async () => {
    const workspaceRoot = createTempWorkspace("amv-fix-engine-");
    writeWorkspacePackageJson(workspaceRoot);
    writeAmvPackage(workspaceRoot);

    const result = await applyAmvSuggestionFixes({
      workspaceRoot,
      pkgName: "@sap/api-metadata-validator",
      text: "OLD value",
      languageId: "yaml",
      ruleset: "sap:core:v1",
    });

    assert.strictEqual(result.updatedText, "NEW value");
    assert.strictEqual(result.fileWritten, false);
    assert.strictEqual(result.appliedCount, 1);
    assert.strictEqual(result.skippedCount, 0);
    assert.strictEqual(result.beforeValidation.summary.error, 1);
    assert.strictEqual(result.afterValidation.summary.error, 0);
  });

  test("filters fixes by selected rule code", async () => {
    const workspaceRoot = createTempWorkspace("amv-fix-engine-");
    writeWorkspacePackageJson(workspaceRoot);
    writeAmvPackage(workspaceRoot);

    const result = await applyAmvSuggestionFixes({
      workspaceRoot,
      pkgName: "@sap/api-metadata-validator",
      text: "OLD DUP",
      languageId: "yaml",
      ruleset: "sap:core:v1",
      codes: ["dup-rule"],
    });

    assert.strictEqual(result.updatedText, "OLD OK");
    assert.strictEqual(result.appliedCount, 1);
    assert.strictEqual(result.skippedCount, 1);
    assert.strictEqual(result.skippedFixes[0].reason, "Duplicate suggestion skipped.");
  });

  test("skips overlapping suggestions", async () => {
    const workspaceRoot = createTempWorkspace("amv-fix-engine-");
    writeWorkspacePackageJson(workspaceRoot);
    writeAmvPackage(workspaceRoot);

    const result = await applyAmvSuggestionFixes({
      workspaceRoot,
      pkgName: "@sap/api-metadata-validator",
      text: "12345678OVERLAP",
      languageId: "yaml",
      ruleset: "sap:core:v1",
    });

    assert.strictEqual(result.appliedCount, 1);
    assert.strictEqual(result.skippedCount, 1);
    assert.match(result.skippedFixes[0].reason, /Overlapping/);
  });

  test("writes updated text to file when requested", async () => {
    const workspaceRoot = createTempWorkspace("amv-fix-engine-");
    writeWorkspacePackageJson(workspaceRoot);
    writeAmvPackage(workspaceRoot);

    const filePath = path.join(workspaceRoot, "openapi.yaml");
    fs.writeFileSync(filePath, "OLD value", "utf8");

    const result = await applyAmvSuggestionFixes({
      workspaceRoot,
      pkgName: "@sap/api-metadata-validator",
      filePath,
      languageId: "yaml",
      ruleset: "sap:core:v1",
      writeToFile: true,
    });

    assert.strictEqual(result.fileWritten, true);
    assert.strictEqual(fs.readFileSync(filePath, "utf8"), "NEW value");
  });

  test("throws when writeToFile is requested without filePath", async () => {
    await assert.rejects(
      () =>
        applyAmvSuggestionFixes({
          text: "OLD value",
          writeToFile: true,
        }),
      /writeToFile=true requires filePath/,
    );
  });
});
