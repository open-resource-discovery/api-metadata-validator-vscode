const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { getPolicyOptions } = requireDist("client", "playground", "types.js");

const { countRulesBySeverity, filterRulesBeforeSeverity, filterRulesForDisplay, normalizeRuleSeverity } = requireDist(
  "client",
  "playground",
  "rules.js",
);

function rule(code, severity, formats = [], description = null, remedy = null) {
  return {
    code,
    severity,
    weight: 1,
    description,
    remedy,
    formats,
  };
}

suite("playground rules contracts", () => {
  test("uses the selected host catalogue and falls back to the four public profiles", () => {
    const ids = (selected, catalog) => getPolicyOptions(selected, catalog).map((p) => p.id);
    assert.deepStrictEqual(ids("sap:core:v1"), ["sap:core:v1", "sap:core:v2", "sap:base:v1", "sap:dp:v1"]);
    assert.deepStrictEqual(ids("example:agents:v1", ["example:other:v1"]), ["example:other:v1", "example:agents:v1"]);
    assert.deepStrictEqual(ids("example:agents:v1", ["example:agents:v1"]), ["example:agents:v1"]);
    // empty array must fall back to public policies, not collapse to one entry
    assert.deepStrictEqual(ids("sap:core:v1", []), ["sap:core:v1", "sap:core:v2", "sap:base:v1", "sap:dp:v1"]);
  });

  test("normalizes display severities", () => {
    assert.strictEqual(normalizeRuleSeverity("error"), "error");
    assert.strictEqual(normalizeRuleSeverity("warn"), "warning");
    assert.strictEqual(normalizeRuleSeverity("info"), "info");
    assert.strictEqual(normalizeRuleSeverity("hint"), null);
  });

  test("filters rules by OpenAPI 3 aliases and query", () => {
    const rules = [
      rule("sap-oas3-summary", "error", ["isOpenAPIV3"], "operation summary"),
      rule("sap-oas2-summary", "error", ["isOpenAPIV2"], "operation summary"),
      rule("sap-ord-rule", "warn", ["ordDocument"], "ord rule"),
    ];

    const result = filterRulesBeforeSeverity(rules, "openapi3", "summary");

    assert.deepStrictEqual(
      result.map((item) => item.code),
      ["sap-oas3-summary"],
    );
  });

  test("filters ORD document rules without matching ORD config rules", () => {
    const rules = [
      rule("sap-ord-document", "error", ["openResourceDiscoveryDocument"]),
      rule("sap-ord-config", "error", ["openResourceDiscoveryConfiguration"]),
    ];

    const result = filterRulesBeforeSeverity(rules, "ordDocument", "");

    assert.deepStrictEqual(
      result.map((item) => item.code),
      ["sap-ord-document"],
    );
  });

  test("filters by enabled display severity", () => {
    const rules = [
      rule("error-rule", "error", []),
      rule("warn-rule", "warn", []),
      rule("info-rule", "info", []),
      rule("hint-rule", "hint", []),
    ];

    const result = filterRulesForDisplay(rules, null, "", new Set(["error", "info"]));

    assert.deepStrictEqual(
      result.map((item) => item.code),
      ["error-rule", "info-rule"],
    );
  });

  test("counts supported rules by severity", () => {
    const counts = countRulesBySeverity([
      rule("error-1", "error"),
      rule("error-2", "error"),
      rule("warn-1", "warn"),
      rule("info-1", "info"),
      rule("hint-1", "hint"),
    ]);

    assert.deepStrictEqual(counts, {
      error: 2,
      warning: 1,
      info: 1,
    });
  });

  test("matches document type aliases for non-OpenAPI formats", () => {
    const rules = [
      rule("graphql-rule", "error", ["isGraphQL"]),
      rule("edmx-rule", "error", ["isEDMX"]),
      rule("a2a-rule", "error", ["a2aAgentCard"]),
      rule("mcp-rule", "error", ["mcpServerCard"]),
    ];

    assert.deepStrictEqual(
      filterRulesBeforeSeverity(rules, "graphql", "").map((item) => item.code),
      ["graphql-rule"],
    );
    assert.deepStrictEqual(
      filterRulesBeforeSeverity(rules, "edmx", "").map((item) => item.code),
      ["edmx-rule"],
    );
    assert.deepStrictEqual(
      filterRulesBeforeSeverity(rules, "a2aAgentCard", "").map((item) => item.code),
      ["a2a-rule"],
    );
    assert.deepStrictEqual(
      filterRulesBeforeSeverity(rules, "mcpServerCard", "").map((item) => item.code),
      ["mcp-rule"],
    );
  });
});
