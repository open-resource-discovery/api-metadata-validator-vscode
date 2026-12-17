const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { URI } = require("vscode-uri");

const { requireDist } = require("./helpers/loadDist");
const { createTempWorkspace, writeWorkspacePackageJson } = require("./helpers/tempWorkspace");

const { chooseBestRoot, listClientRoots, serializeRoots } = requireDist("server", "agent", "mcp", "mcpRoots.js");

const { getSupportedDocumentTypes, loadAgentCatalog } = requireDist("server", "agent", "mcp", "mcpCatalog.js");

function writeAmvPackage(workspaceRoot, rulesets) {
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
    `exports.validateText = async () => [];
     exports.getAvailableRulesets = () => ${JSON.stringify(rulesets)};`,
    "utf8",
  );
}

function serverWithRoots(roots) {
  return {
    server: {
      request: async (payload) => {
        assert.deepStrictEqual(payload, {
          method: "roots/list",
          params: {},
        });

        return { roots };
      },
    },
  };
}

function normalizePathForAssert(value) {
  const normalized = path.normalize(value);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

suite("mcp roots and catalog contracts", () => {
  test("lists client roots and converts file URIs to fs paths", async () => {
    const repo = path.resolve("/repo");
    const roots = await listClientRoots(
      serverWithRoots([
        { uri: URI.file(repo).toString(), name: "repo" },
        { uri: "https://example.test/root", name: "remote" },
      ]),
    );

    assert.strictEqual(roots.length, 2);
    assert.strictEqual(roots[0].name, "repo");
    assert.strictEqual(normalizePathForAssert(roots[0].fsPath), normalizePathForAssert(repo));
    assert.strictEqual(roots[1].fsPath, undefined);
  });

  test("returns empty roots when client roots are unavailable", async () => {
    assert.deepStrictEqual(await listClientRoots({}), []);
    assert.deepStrictEqual(
      await listClientRoots({
        server: {
          request: async () => {
            throw new Error("unavailable");
          },
        },
      }),
      [],
    );
  });

  test("chooses best root by requested file path, env root, and fallback order", () => {
    const repo = path.resolve("/repo");
    const nested = path.join(repo, "services", "orders");

    const roots = [
      { uri: URI.file(repo).toString(), fsPath: repo },
      { uri: URI.file(nested).toString(), fsPath: nested },
    ];

    assert.strictEqual(
      normalizePathForAssert(
        chooseBestRoot({
          roots,
          requestedFilePath: path.join(nested, "openapi.yaml"),
        }),
      ),
      normalizePathForAssert(nested),
    );

    assert.strictEqual(
      normalizePathForAssert(
        chooseBestRoot({
          roots,
          envWorkspaceRoot: repo,
        }),
      ),
      normalizePathForAssert(repo),
    );

    assert.strictEqual(
      normalizePathForAssert(
        chooseBestRoot({
          roots: [],
          envWorkspaceRoot: repo,
        }),
      ),
      normalizePathForAssert(repo),
    );
  });

  test("serializes roots with nullable fields", () => {
    assert.deepStrictEqual(
      serializeRoots([
        {
          uri: "file:///repo",
          name: "repo",
          fsPath: "/repo",
        },
        {
          uri: "https://example.test/root",
        },
      ]),
      [
        {
          uri: "file:///repo",
          name: "repo",
          fsPath: "/repo",
        },
        {
          uri: "https://example.test/root",
          name: null,
          fsPath: null,
        },
      ],
    );
  });

  test("returns supported document types", () => {
    const types = getSupportedDocumentTypes();

    assert.ok(types.includes("openapi3"));
    assert.ok(types.includes("ordDocument"));
    assert.ok(types.includes("mcpServerCard"));
  });

  test("loads catalog from workspace package and completes rulesets/document types", async () => {
    const workspaceRoot = createTempWorkspace("amv-catalog-");

    writeWorkspacePackageJson(workspaceRoot);
    writeAmvPackage(workspaceRoot, ["sap:core:v1", "sap:base:v1", "custom:demo:v1"]);

    const catalog = await loadAgentCatalog({
      workspaceRoot,
      pkgName: "@sap/api-metadata-validator",
      defaultRuleset: "sap:core:v1",
    });

    assert.strictEqual(catalog.workspaceRoot, workspaceRoot);
    assert.deepStrictEqual(catalog.completeRulesets("sap:").sort(), ["sap:base:v1", "sap:core:v1"]);
    assert.deepStrictEqual(catalog.completeDocumentTypes("openapi"), ["openapi2", "openapi3"]);
  });
});
