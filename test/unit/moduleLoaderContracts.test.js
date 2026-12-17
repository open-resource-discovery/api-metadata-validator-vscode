const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const { requireDist } = require("./helpers/loadDist");
const { createTempWorkspace } = require("./helpers/tempWorkspace");

const { findPackageJsonCandidates, loadAmvApi, loadModuleWithRequireOrImport, loadValidatorApi } = requireDist(
  "server",
  "validator",
  "moduleLoader.js",
);

function writePackageJson(dir, pkg = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify(
      {
        name: "workspace",
        version: "1.0.0",
        ...pkg,
      },
      null,
      2,
    ),
    "utf8",
  );
}

function writeFakePackage(workspaceRoot, packageName, source) {
  const packageDir = path.join(workspaceRoot, "node_modules", ...packageName.split("/"));
  fs.mkdirSync(packageDir, { recursive: true });

  fs.writeFileSync(
    path.join(packageDir, "package.json"),
    JSON.stringify(
      {
        name: packageName,
        version: "1.0.0",
        main: "index.js",
      },
      null,
      2,
    ),
    "utf8",
  );

  fs.writeFileSync(path.join(packageDir, "index.js"), source, "utf8");
}

suite("module loader contracts", () => {
  test("finds package.json candidates from document folder up to workspace root", async () => {
    const workspaceRoot = createTempWorkspace("amv-module-loader-");
    const serviceDir = path.join(workspaceRoot, "services", "orders");
    const apiDir = path.join(serviceDir, "apis");

    writePackageJson(workspaceRoot);
    writePackageJson(serviceDir);
    fs.mkdirSync(apiDir, { recursive: true });

    const candidates = await findPackageJsonCandidates(workspaceRoot, path.join(apiDir, "openapi.yaml"));

    assert.deepStrictEqual(candidates, [
      path.join(serviceDir, "package.json"),
      path.join(workspaceRoot, "package.json"),
    ]);
  });

  test("returns empty package candidates without workspace root", async () => {
    const candidates = await findPackageJsonCandidates(undefined, "/repo/openapi.yaml");

    assert.deepStrictEqual(candidates, []);
  });

  test("loads CommonJS modules via require or import fallback", async () => {
    const workspaceRoot = createTempWorkspace("amv-module-loader-");
    writePackageJson(workspaceRoot);
    writeFakePackage(
      workspaceRoot,
      "fake-module",
      `
        module.exports = {
          marker: "loaded"
        };
      `,
    );

    const req = createRequire(path.join(workspaceRoot, "package.json"));
    const loaded = await loadModuleWithRequireOrImport(req, "fake-module");

    assert.deepStrictEqual(loaded, { marker: "loaded" });
  });

  test("loads AMV validateText API from workspace package", async () => {
    const workspaceRoot = createTempWorkspace("amv-module-loader-");
    const documentPath = path.join(workspaceRoot, "openapi.yaml");

    writePackageJson(workspaceRoot);
    writeFakePackage(
      workspaceRoot,
      "@sap/api-metadata-validator",
      `
        exports.validateText = async () => [{ messages: [] }];
        exports.getRuleUrl = (code) => "https://example.test/rules/" + code;
      `,
    );

    const api = await loadAmvApi(workspaceRoot, "@sap/api-metadata-validator", documentPath);

    assert.ok(api);
    assert.strictEqual(typeof api.validateText, "function");
    assert.strictEqual(api.getRuleUrl("test-rule"), "https://example.test/rules/test-rule");
  });

  test("loads validator validateFile API from workspace package", async () => {
    const workspaceRoot = createTempWorkspace("amv-module-loader-");
    const documentPath = path.join(workspaceRoot, "openapi.yaml");

    writePackageJson(workspaceRoot);
    writeFakePackage(
      workspaceRoot,
      "@sap/api-metadata-validator",
      `
        exports.validateFile = async () => [{ messages: [] }];
      `,
    );

    const api = await loadValidatorApi(workspaceRoot, "@sap/api-metadata-validator", documentPath);

    assert.ok(api);
    assert.strictEqual(typeof api.validateFile, "function");
  });

  test("returns null when package API cannot be loaded", async () => {
    const workspaceRoot = createTempWorkspace("amv-module-loader-");
    writePackageJson(workspaceRoot);

    assert.strictEqual(await loadAmvApi(workspaceRoot, "missing-package"), null);
    assert.strictEqual(await loadValidatorApi(workspaceRoot, "missing-package"), null);
  });
});
