const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { clampMaxFindings } = requireDist("client", "agent", "native", "input.js");
const { buildToolPayload, toToolFinding } = requireDist("client", "agent", "native", "toolPayload.js");

function range() {
  return {
    start: { line: 1, character: 2 },
    end: { line: 1, character: 5 },
  };
}

suite("native tool contracts", () => {
  test("clamps max findings to supported bounds", () => {
    assert.strictEqual(clampMaxFindings(undefined), 50);
    assert.strictEqual(clampMaxFindings("100"), 50);
    assert.strictEqual(clampMaxFindings(0), 1);
    assert.strictEqual(clampMaxFindings(1.9), 1);
    assert.strictEqual(clampMaxFindings(42), 42);
    assert.strictEqual(clampMaxFindings(500), 200);
  });

  test("normalizes findings for tool output", () => {
    const output = toToolFinding({
      code: "rule-a",
      severity: "error",
      message: "Message",
      source: "/repo/openapi.yaml",
      range: range(),
      path: ["info", "title"],
      documentationUrl: "https://example.test/rule-a",
      suggestion: {
        title: "Accept suggestion",
        replacementText: "Better text",
        range: range(),
      },
    });

    assert.deepStrictEqual(output, {
      code: "rule-a",
      severity: "error",
      message: "Message",
      path: ["info", "title"],
      range: range(),
      documentationUrl: "https://example.test/rule-a",
      suggestion: {
        title: "Accept suggestion",
        replacementText: "Better text",
        range: range(),
      },
    });
  });

  test("uses nulls for optional finding fields in tool output", () => {
    const output = toToolFinding({
      code: "rule-b",
      severity: "warn",
      message: "Message",
      source: "/repo/openapi.yaml",
      range: range(),
    });

    assert.deepStrictEqual(output, {
      code: "rule-b",
      severity: "warn",
      message: "Message",
      path: null,
      range: range(),
      documentationUrl: null,
      suggestion: null,
    });
  });

  test("builds successful tool payload", () => {
    const payload = buildToolPayload({
      valid: true,
      rulesetResolved: "sap:core:v1",
      aiEnabled: false,
      summary: {
        total: 0,
        error: 0,
        warn: 0,
        info: 0,
        hint: 0,
        fixable: 0,
      },
      findings: [],
    });

    assert.strictEqual(payload.valid, true);
    assert.strictEqual(payload.ruleset, "sap:core:v1");
    assert.strictEqual(payload.aiEnabled, false);
    assert.strictEqual(payload.findings.length, 0);
    assert.match(payload.nextStep, /Validation passed/);
  });

  test("builds failing tool payload with next-step guidance", () => {
    const payload = buildToolPayload({
      valid: false,
      rulesetResolved: undefined,
      aiEnabled: true,
      message: "Validation failed",
      summary: {
        total: 1,
        error: 1,
        warn: 0,
        info: 0,
        hint: 0,
        fixable: 1,
      },
      findings: [
        {
          code: "rule-c",
          severity: "error",
          message: "Error",
          source: "/repo/openapi.yaml",
          range: range(),
        },
      ],
    });

    assert.strictEqual(payload.valid, false);
    assert.strictEqual(payload.ruleset, null);
    assert.strictEqual(payload.aiEnabled, true);
    assert.strictEqual(payload.message, "Validation failed");
    assert.strictEqual(payload.findings.length, 1);
    assert.match(payload.nextStep, /run validate_api_metadata again/);
  });
});
