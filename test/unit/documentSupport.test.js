const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { hasSupportedAmvExtension, isIgnoredAmvFile, isSupportedAmvDocument, parseJsonObject } = requireDist(
  "shared",
  "documentSupport.js",
);

suite("documentSupport", () => {
  test("recognizes supported AMV file extensions", () => {
    assert.strictEqual(hasSupportedAmvExtension("/tmp/openapi.yaml"), true);
    assert.strictEqual(hasSupportedAmvExtension("/tmp/openapi.yml"), true);
    assert.strictEqual(hasSupportedAmvExtension("/tmp/openapi.json"), true);
    assert.strictEqual(hasSupportedAmvExtension("/tmp/schema.graphql"), true);
    assert.strictEqual(hasSupportedAmvExtension("/tmp/service.edmx"), true);
    assert.strictEqual(hasSupportedAmvExtension("/tmp/app.js"), false);
  });

  test("ignores known non-AMV config files", () => {
    assert.strictEqual(isIgnoredAmvFile("/repo/package.json"), true);
    assert.strictEqual(isIgnoredAmvFile("/repo/package-lock.json"), true);
    assert.strictEqual(isIgnoredAmvFile("/repo/tsconfig.json"), true);
    assert.strictEqual(isIgnoredAmvFile("/repo/.vscode/settings.json"), true);
    assert.strictEqual(isIgnoredAmvFile("/repo/openapi.json"), false);
  });

  test("parses only JSON objects", () => {
    assert.deepStrictEqual(parseJsonObject('{"openapi":"3.0.0"}'), { openapi: "3.0.0" });
    assert.strictEqual(parseJsonObject("[1,2,3]"), null);
    assert.strictEqual(parseJsonObject("{invalid"), null);
  });

  test("recognizes OpenAPI YAML and JSON documents", () => {
    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/openapi.yaml",
        text: "openapi: 3.0.0\ninfo:\n  title: Test\n  version: 1.0.0\npaths: {}\n",
      }),
      true,
    );

    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/openapi.json",
        text: JSON.stringify({ openapi: "3.0.0", info: { title: "Test", version: "1.0.0" }, paths: {} }),
      }),
      true,
    );
  });

  test("recognizes GraphQL and EDMX documents", () => {
    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/schema.graphql",
        text: "type Query { orders: [Order!]! }\ntype Order { id: ID! }",
      }),
      true,
    );

    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/service.edmx",
        text: '<edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx"></edmx:Edmx>',
      }),
      true,
    );
  });

  test("recognizes ORD config and A2A agent card JSON", () => {
    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/.ord-config.json",
        text: JSON.stringify({
          openResourceDiscoveryV1: {
            documents: [{ url: "https://example.com/ord.json", accessStrategies: [{ type: "open" }] }],
          },
        }),
      }),
      true,
    );

    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/agent-card.json",
        text: JSON.stringify({
          protocolVersion: "0.2.5",
          name: "Demo Agent",
          description: "Demo",
          url: "https://example.com/a2a",
          version: "1.0.0",
          capabilities: { streaming: true },
          defaultInputModes: ["text/plain"],
          defaultOutputModes: ["text/plain"],
          skills: [{ id: "demo", name: "Demo", description: "Demo skill" }],
        }),
      }),
      true,
    );
  });

  test("rejects unsupported or ignored documents", () => {
    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/random.json",
        text: JSON.stringify({ hello: "world" }),
      }),
      false,
    );

    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/package.json",
        text: JSON.stringify({ openapi: "3.0.0" }),
      }),
      false,
    );

    assert.strictEqual(
      isSupportedAmvDocument({
        fsPath: "/repo/app.js",
        text: "openapi: 3.0.0",
      }),
      false,
    );
  });
});
