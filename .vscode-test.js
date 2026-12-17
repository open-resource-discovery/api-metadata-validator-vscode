// VS Code Extension Test CLI config
// See: https://code.visualstudio.com/api/working-with-extensions/testing-extension

const path = require("path");
const { defineConfig } = require("@vscode/test-cli");

module.exports = defineConfig({
  files: "dist/test/**/*.test.js",
  workspaceFolder: path.resolve(__dirname, "./test/fixtures/workspace"),
  mocha: {
    ui: "tdd",
    timeout: 20000,
  },
});
