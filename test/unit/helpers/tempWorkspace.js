const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function createTempWorkspace(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeWorkspacePackageJson(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "workspace", version: "1.0.0" }, null, 2),
    "utf8",
  );
}

function writeFakeAmvPackage(workspaceRoot, source) {
  const packageDir = path.join(workspaceRoot, "node_modules", "@sap", "api-metadata-validator");
  fs.mkdirSync(packageDir, { recursive: true });

  fs.writeFileSync(
    path.join(packageDir, "package.json"),
    JSON.stringify({ name: "@sap/api-metadata-validator", version: "1.0.0", main: "index.js" }, null, 2),
    "utf8",
  );

  fs.writeFileSync(path.join(packageDir, "index.js"), source, "utf8");
}

module.exports = { createTempWorkspace, writeWorkspacePackageJson, writeFakeAmvPackage };
