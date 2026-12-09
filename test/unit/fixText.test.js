const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { buildReplacementPreservingQuotes } = requireDist("client", "extension", "fixText.js");

suite("safe suggestion replacement", () => {
  test("returns replacement unchanged for unquoted current text", () => {
    assert.strictEqual(buildReplacementPreservingQuotes("Old value", "New value"), "New value");
  });

  test("preserves double quotes and JSON-escapes replacement content", () => {
    assert.strictEqual(
      buildReplacementPreservingQuotes('"Old value"', 'New "quoted" value'),
      '"New \\"quoted\\" value"',
    );
  });

  test("does not double-wrap already quoted replacement text", () => {
    assert.strictEqual(buildReplacementPreservingQuotes('"Old value"', '"Already quoted"'), '"Already quoted"');
  });

  test("preserves single quotes and escapes apostrophes", () => {
    assert.strictEqual(buildReplacementPreservingQuotes("'Old value'", "Bob's order"), "'Bob''s order'");
  });

  test("keeps numeric or plain scalar replacements unquoted when current text is unquoted", () => {
    assert.strictEqual(buildReplacementPreservingQuotes("42", "43"), "43");
  });

  test("returns replacement unchanged when current text or replacement is empty", () => {
    assert.strictEqual(buildReplacementPreservingQuotes("", "New value"), "New value");
    assert.strictEqual(buildReplacementPreservingQuotes('"Old value"', ""), "");
  });
});
