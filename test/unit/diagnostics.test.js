const assert = require("node:assert");
const path = require("node:path");

const { DiagnosticSeverity } = require("vscode-languageserver/node");
const { URI } = require("vscode-uri");

const { repoRoot, requireDist } = require("./helpers/loadDist");

const { DiagnosticsPublisher, readSuggestionFromDiagnostic } = requireDist("server", "validation", "diagnostics.js");

function createConnectionRecorder() {
  const diagnostics = [];
  const notifications = [];
  const logs = [];

  return {
    connection: {
      sendDiagnostics: (params) => diagnostics.push(params),
      sendNotification: (method, params) => notifications.push({ method, params }),
      console: {
        log: (message) => logs.push(message),
      },
    },
    diagnostics,
    notifications,
    logs,
  };
}

function range(line = 0, start = 0, end = 5) {
  return {
    start: { line, character: start },
    end: { line, character: end },
  };
}

function finding(overrides = {}) {
  return {
    code: "test-rule",
    message: "Test message",
    severity: "error",
    source: "",
    range: range(),
    ...overrides,
  };
}

suite("diagnostics publisher", () => {
  test("extracts suggestion data from diagnostics", () => {
    const suggestion = {
      title: "Accept suggestion",
      replacementText: "Better text",
      range: range(2, 4, 10),
    };

    const diag = {
      range: range(),
      message: "Message",
      data: { suggestion },
    };

    assert.deepStrictEqual(readSuggestionFromDiagnostic(diag), suggestion);
  });

  test("ignores invalid or empty diagnostic suggestion data", () => {
    assert.strictEqual(readSuggestionFromDiagnostic({ range: range(), message: "Message" }), undefined);
    assert.strictEqual(
      readSuggestionFromDiagnostic({
        range: range(),
        message: "Message",
        data: { suggestion: { replacementText: "" } },
      }),
      undefined,
    );
    assert.strictEqual(
      readSuggestionFromDiagnostic({
        range: range(),
        message: "Message",
        data: { suggestion: { replacementText: 42 } },
      }),
      undefined,
    );
  });

  test("maps findings to diagnostics and preserves suggestion data", () => {
    const { connection, diagnostics, notifications } = createConnectionRecorder();
    const publisher = new DiagnosticsPublisher(connection);

    const rootFsPath = path.join(repoRoot, "test-workspace", "openapi.yaml");
    const rootUri = URI.file(rootFsPath).toString();

    publisher.publishResults(rootUri, rootFsPath, [
      finding({ code: "error-rule", severity: "error", range: range(0, 0, 1) }),
      finding({ code: "warn-rule", severity: "warn", range: range(1, 0, 1) }),
      finding({ code: "info-rule", severity: "info", range: range(2, 0, 1) }),
      finding({ code: "hint-rule", severity: "hint", range: range(3, 0, 1) }),
      finding({
        code: "suggestion-rule",
        severity: "error",
        range: range(4, 0, 1),
        suggestion: {
          title: "Accept suggestion",
          replacementText: "Better text",
          range: range(4, 0, 1),
        },
      }),
    ]);

    const published = diagnostics.find((entry) => entry.uri === rootUri);
    assert.ok(published, "Expected diagnostics for root URI");

    assert.strictEqual(published.diagnostics.length, 5);
    assert.strictEqual(published.diagnostics[0].severity, DiagnosticSeverity.Error);
    assert.strictEqual(published.diagnostics[1].severity, DiagnosticSeverity.Warning);
    assert.strictEqual(published.diagnostics[2].severity, DiagnosticSeverity.Information);
    assert.strictEqual(published.diagnostics[3].severity, DiagnosticSeverity.Hint);

    const suggestionDiagnostic = published.diagnostics.find((diag) => diag.code === "suggestion-rule");
    assert.ok(suggestionDiagnostic, "Expected suggestion diagnostic");
    assert.deepStrictEqual(readSuggestionFromDiagnostic(suggestionDiagnostic), {
      title: "Accept suggestion",
      replacementText: "Better text",
      range: range(4, 0, 1),
    });

    assert.deepStrictEqual(notifications[0], {
      method: "amv/publishFindings",
      params: {
        rootUri,
        findings: [
          finding({ code: "error-rule", severity: "error", range: range(0, 0, 1) }),
          finding({ code: "warn-rule", severity: "warn", range: range(1, 0, 1) }),
          finding({ code: "info-rule", severity: "info", range: range(2, 0, 1) }),
          finding({ code: "hint-rule", severity: "hint", range: range(3, 0, 1) }),
          finding({
            code: "suggestion-rule",
            severity: "error",
            range: range(4, 0, 1),
            suggestion: {
              title: "Accept suggestion",
              replacementText: "Better text",
              range: range(4, 0, 1),
            },
          }),
        ],
        meta: undefined,
      },
    });
  });

  test("resolves relative finding sources against the root document directory", () => {
    const { connection, diagnostics } = createConnectionRecorder();
    const publisher = new DiagnosticsPublisher(connection);

    const rootFsPath = path.join(repoRoot, "test-workspace", "apis", "openapi.yaml");
    const rootUri = URI.file(rootFsPath).toString();
    const relativeSource = "common.yaml";
    const expectedSourceUri = URI.file(path.join(path.dirname(rootFsPath), relativeSource)).toString();

    publisher.publishResults(rootUri, rootFsPath, [finding({ source: relativeSource })]);

    assert.ok(
      diagnostics.some((entry) => entry.uri === expectedSourceUri && entry.diagnostics.length === 1),
      `Expected diagnostics for ${expectedSourceUri}`,
    );
  });

  test("merges diagnostics for shared source files across roots and clears only one root contribution", () => {
    const { connection, diagnostics, notifications } = createConnectionRecorder();
    const publisher = new DiagnosticsPublisher(connection);

    const rootAFsPath = path.join(repoRoot, "test-workspace", "apis", "openapi-a.yaml");
    const rootBFsPath = path.join(repoRoot, "test-workspace", "apis", "openapi-b.yaml");
    const rootAUri = URI.file(rootAFsPath).toString();
    const rootBUri = URI.file(rootBFsPath).toString();

    const sharedFsPath = path.join(repoRoot, "test-workspace", "apis", "shared.yaml");
    const sharedUri = URI.file(sharedFsPath).toString();

    publisher.publishResults(rootAUri, rootAFsPath, [finding({ code: "from-a", source: sharedFsPath })]);
    publisher.publishResults(rootBUri, rootBFsPath, [finding({ code: "from-b", source: sharedFsPath })]);

    const mergedForShared = diagnostics.filter((entry) => entry.uri === sharedUri).at(-1);
    assert.ok(mergedForShared, "Expected diagnostics for shared source");
    assert.deepStrictEqual(
      mergedForShared.diagnostics.map((diag) => diag.code),
      ["from-a", "from-b"],
    );

    publisher.clearResults(rootAUri);

    const afterClear = diagnostics.filter((entry) => entry.uri === sharedUri).at(-1);
    assert.ok(afterClear, "Expected diagnostics for shared source after clear");
    assert.deepStrictEqual(
      afterClear.diagnostics.map((diag) => diag.code),
      ["from-b"],
    );

    const clearNotification = notifications.at(-1);
    assert.deepStrictEqual(clearNotification, {
      method: "amv/publishFindings",
      params: {
        rootUri: rootAUri,
        findings: [],
        meta: null,
      },
    });
  });

  test("clears diagnostics for stale source files when a root is republished with different sources", () => {
    const { connection, diagnostics } = createConnectionRecorder();
    const publisher = new DiagnosticsPublisher(connection);

    const rootFsPath = path.join(repoRoot, "test-workspace", "apis", "openapi.yaml");
    const rootUri = URI.file(rootFsPath).toString();

    const firstFsPath = path.join(repoRoot, "test-workspace", "apis", "first.yaml");
    const secondFsPath = path.join(repoRoot, "test-workspace", "apis", "second.yaml");
    const firstUri = URI.file(firstFsPath).toString();
    const secondUri = URI.file(secondFsPath).toString();

    publisher.publishResults(rootUri, rootFsPath, [finding({ code: "first", source: firstFsPath })]);
    publisher.publishResults(rootUri, rootFsPath, [finding({ code: "second", source: secondFsPath })]);

    const clearedFirst = diagnostics.filter((entry) => entry.uri === firstUri).at(-1);
    const publishedSecond = diagnostics.filter((entry) => entry.uri === secondUri).at(-1);

    assert.ok(clearedFirst, "Expected stale first source to be updated");
    assert.deepStrictEqual(clearedFirst.diagnostics, []);

    assert.ok(publishedSecond, "Expected second source diagnostics");
    assert.deepStrictEqual(
      publishedSecond.diagnostics.map((diag) => diag.code),
      ["second"],
    );
  });
});
