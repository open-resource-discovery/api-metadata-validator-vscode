const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { findingsFromAmvResult, findingsFromApiResult, extHintFrom, mapSeverity } = requireDist(
  "server",
  "validator",
  "findings.js",
);

const { parseValidatorJson } = requireDist("server", "validator", "outputParser.js");

suite("finding parsing", () => {
  test("parses fake-validator style file message output", () => {
    const findings = parseValidatorJson(
      JSON.stringify([
        {
          filePath: "/repo/openapi.yaml",
          messages: [
            {
              code: "test-rule",
              message: "Test error",
              severity: "error",
              range: {
                start: { line: 0, character: 0 },
                end: { line: 0, character: 5 },
              },
            },
          ],
        },
      ]),
      "/fallback.yaml",
    );

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "test-rule");
    assert.strictEqual(findings[0].message, "Test error");
    assert.strictEqual(findings[0].severity, "error");
    assert.strictEqual(findings[0].source, "/repo/openapi.yaml");
    assert.deepStrictEqual(findings[0].range, {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 5 },
    });
  });

  test("parses result arrays embedded in noisy CLI output", () => {
    const findings = parseValidatorJson(
      `Some banner text
[
  {
    "code": "sap-rule",
    "message": "Missing field",
    "severity": 1,
    "source": "/repo/openapi.yaml",
    "path": ["info", "title"],
    "range": {
      "start": { "line": 2, "character": 1 },
      "end": { "line": 2, "character": 5 }
    }
  }
]
Trailing text`,
      "/fallback.yaml",
    );

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "sap-rule");
    assert.strictEqual(findings[0].severity, "warn");
    assert.deepStrictEqual(findings[0].path, ["info", "title"]);
  });

  test("parses object suggestions and documentation URLs", () => {
    const findings = parseValidatorJson(
      JSON.stringify({
        results: [
          {
            code: "suggest-rule",
            message: "Replace value",
            severity: "information",
            source: "/repo/openapi.yaml",
            documentationUrl: "https://example.com/rules/suggest-rule",
            suggestion: {
              title: "Accept suggestion",
              replacementText: "New value",
              range: {
                start: { line: 3, character: 2 },
                end: { line: 3, character: 8 },
              },
            },
          },
        ],
      }),
      "/fallback.yaml",
    );

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].severity, "info");
    assert.strictEqual(findings[0].documentationUrl, "https://example.com/rules/suggest-rule");
    assert.deepStrictEqual(findings[0].suggestion, {
      title: "Accept suggestion",
      replacementText: "New value",
      range: {
        start: { line: 3, character: 2 },
        end: { line: 3, character: 8 },
      },
    });
  });

  test("returns a parser diagnostic for invalid validator output", () => {
    const findings = parseValidatorJson("not json", "/repo/openapi.yaml");

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "amv-output-parse");
    assert.strictEqual(findings[0].severity, "error");
    assert.strictEqual(findings[0].source, "/repo/openapi.yaml");
  });

  test("maps AMV API findings with message-embedded suggestions", () => {
    const findings = findingsFromAmvResult(
      {
        getRuleUrl: (code) => `https://example.com/rules/${code}`,
      },
      [
        {
          messages: [
            {
              code: "grammar-rule",
              message: "Grammar issue. Suggestion: Better text Original Text: Bad text",
              severity: 0,
              path: ["info", "description"],
              range: {
                start: { line: 1, character: 2 },
                end: { line: 1, character: 10 },
              },
            },
          ],
        },
      ],
      "/repo/openapi.yaml",
    );

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "grammar-rule");
    assert.strictEqual(findings[0].message, "Grammar issue.");
    assert.strictEqual(findings[0].severity, "error");
    assert.strictEqual(findings[0].documentationUrl, "https://example.com/rules/grammar-rule");
    assert.deepStrictEqual(findings[0].path, ["info", "description"]);
    assert.deepStrictEqual(findings[0].suggestion, {
      title: undefined,
      replacementText: "Better text",
      range: undefined,
    });
  });

  test("maps validator API findings and source fallback", () => {
    const findings = findingsFromApiResult(
      {
        getRuleUrl: (code) => `https://example.com/rules/${code}`,
      },
      [
        {
          filePath: "/repo/root.yaml",
          messages: [
            {
              rule: "api-rule",
              msg: "API issue",
              severity: 2,
              jsonPath: ["paths", "/orders"],
              location: {
                start: { line: 4, column: 2 },
                end: { line: 4, column: 8 },
              },
            },
          ],
        },
      ],
      "/fallback.yaml",
    );

    assert.strictEqual(findings.length, 1);
    assert.strictEqual(findings[0].code, "api-rule");
    assert.strictEqual(findings[0].message, "API issue");
    assert.strictEqual(findings[0].severity, "info");
    assert.strictEqual(findings[0].source, "/repo/root.yaml");
    assert.deepStrictEqual(findings[0].path, ["paths", "/orders"]);
  });

  test("normalizes severity and extension hints", () => {
    assert.strictEqual(mapSeverity("warning"), "warn");
    assert.strictEqual(mapSeverity("information"), "info");
    assert.strictEqual(mapSeverity(0), "error");
    assert.strictEqual(mapSeverity(3), "hint");
    assert.strictEqual(mapSeverity(undefined), "warn");

    assert.strictEqual(extHintFrom("/repo/openapi.yml"), "yaml");
    assert.strictEqual(extHintFrom("/repo/schema.graphqls"), "graphql");
    assert.strictEqual(extHintFrom("/repo/service.edmx"), "xml");
    assert.strictEqual(extHintFrom(undefined, "file:///repo/openapi.json"), "json");
  });
});
