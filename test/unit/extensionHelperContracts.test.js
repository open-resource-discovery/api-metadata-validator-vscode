const assert = require("node:assert");
const path = require("node:path");

const { requireDist } = require("./helpers/loadDist");
const { installVscodeStub, resetVscodeStub } = require("./helpers/vscodeStub");

const vscodeState = installVscodeStub();

const { getFileUriFromArg, getIssueFromArg, getRuleIdFromArg } = requireDist("client", "extension", "issueArgs.js");
const { compileGlobs, shouldIncludeByCompiledGlobs } = requireDist("client", "extension", "globs.js");
const { getOpenSupportedUris, isOpenDocumentUri, isSupportedDoc } = requireDist(
  "client",
  "extension",
  "documentState.js",
);

function range() {
  return {
    start: { line: 0, character: 0 },
    end: { line: 0, character: 1 },
  };
}

function issue(overrides = {}) {
  return {
    id: "1",
    rootUri: "file:///repo/openapi.yaml",
    sourceUri: "file:///repo/openapi.yaml",
    code: "rule-a",
    message: "Message",
    severity: "error",
    range: range(),
    ...overrides,
  };
}

function document(fsPath, text, scheme = "file") {
  return {
    uri: {
      scheme,
      fsPath,
      toString() {
        return scheme === "file" ? `file://${fsPath.replace(/\\/g, "/")}` : `${scheme}:test`;
      },
    },
    getText() {
      return text;
    },
  };
}

suite("extension helper contracts", () => {
  setup(() => {
    resetVscodeStub();
  });

  test("extracts issue, file URI, and rule ID from command arguments", () => {
    const item = issue({ code: "sap-rule", sourceUri: "file:///repo/common.yaml" });

    assert.deepStrictEqual(getIssueFromArg(item), item);
    assert.deepStrictEqual(getIssueFromArg({ issue: item }), item);

    assert.strictEqual(getFileUriFromArg("file:///repo/openapi.yaml"), "file:///repo/openapi.yaml");
    assert.strictEqual(getFileUriFromArg({ fileUri: "file:///repo/openapi.yaml" }), "file:///repo/openapi.yaml");
    assert.strictEqual(getFileUriFromArg(item), "file:///repo/common.yaml");

    assert.strictEqual(getRuleIdFromArg({ ruleId: "sap-rule" }), "sap-rule");
    assert.strictEqual(getRuleIdFromArg(item), "sap-rule");

    assert.strictEqual(getIssueFromArg({}), undefined);
    assert.strictEqual(getFileUriFromArg({}), undefined);
    assert.strictEqual(getRuleIdFromArg({}), undefined);
  });

  test("applies positive and negative compiled globs relative to workspace", () => {
    const repo = path.resolve("/repo");
    vscodeState.workspaceFolder = {
      uri: {
        fsPath: repo,
      },
    };

    const compiled = compileGlobs(["**/*.yaml", "!**/node_modules/**"]);

    const included = {
      fsPath: path.join(repo, "apis", "openapi.yaml"),
    };
    const excluded = {
      fsPath: path.join(repo, "node_modules", "pkg", "openapi.yaml"),
    };
    const unmatched = {
      fsPath: path.join(repo, "src", "app.js"),
    };

    assert.strictEqual(shouldIncludeByCompiledGlobs(included, compiled), true);
    assert.strictEqual(shouldIncludeByCompiledGlobs(excluded, compiled), false);
    assert.strictEqual(shouldIncludeByCompiledGlobs(unmatched, compiled), false);
  });

  test("detects supported open file documents", () => {
    const repo = path.resolve("/repo");

    const supported = document(
      path.join(repo, "openapi.yaml"),
      "openapi: 3.0.0\ninfo:\n  title: API\n  version: 1.0.0\npaths: {}\n",
    );

    const unsupported = document(path.join(repo, "package.json"), '{"hello":"world"}');
    const untitled = document("", "openapi: 3.0.0\n", "untitled");

    vscodeState.textDocuments = [supported, unsupported, untitled];

    assert.strictEqual(isSupportedDoc(supported), true);
    assert.strictEqual(isSupportedDoc(unsupported), false);
    assert.strictEqual(isSupportedDoc(untitled), false);

    assert.strictEqual(isOpenDocumentUri(supported.uri.toString()), true);
    assert.deepStrictEqual(
      getOpenSupportedUris().map((uri) => uri.fsPath),
      [supported.uri.fsPath],
    );
  });
});
