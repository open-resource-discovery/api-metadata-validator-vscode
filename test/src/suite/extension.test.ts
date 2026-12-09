import * as assert from "assert";
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";

const EXTENSION_ID = "open-resource-discovery.api-metadata-validator-vscode";
const AMV_SOURCE = "api-metadata-validator";

const OPENAPI = `openapi: 3.0.0
info:
  title: Test API
  version: 1.0.0

# triggerError -> fake validator emits test-rule
x-amv-test: triggerError

paths: {}
`;

const SECOND_OPENAPI = `openapi: 3.0.0
info:
  title: Second Test API
  version: 1.0.0

# triggerError -> fake validator emits test-rule
x-amv-test: triggerError

paths: {}
`;

const MANUAL_OPENAPI = `openapi: 3.0.0
info:
  title: Manual Mode Test API
  version: 1.0.0

# triggerError -> fake validator emits test-rule
x-amv-test: triggerError

paths: {}
`;

const SUGGESTION_OPENAPI = `openapi: 3.0.0
info:
  title: Suggestion Test API
  version: 1.0.0
  description: "Old description"

# triggerSuggestion -> fake validator emits suggestion
x-amv-test: triggerSuggestion

paths: {}
`;

const UNSUPPORTED_JSON = JSON.stringify(
  {
    "x-amv-test": "triggerError",
    "hello": "world",
  },
  null,
  2,
);

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(fn: () => T | undefined, timeoutMs = 10000, stepMs = 200): Promise<T> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const value = fn();
    if (value !== undefined) {
      return value;
    }

    await sleep(stepMs);
  }

  throw new Error(`Timed out after ${timeoutMs}ms`);
}

function workspaceRoot(): string {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, "No workspace folder opened by test runner");
  return folder.uri.fsPath;
}

function fixturePath(fileName: string): string {
  return path.join(workspaceRoot(), fileName);
}

function fixtureUri(fileName: string): vscode.Uri {
  return vscode.Uri.file(fixturePath(fileName));
}

function writeFixture(fileName: string, content: string): void {
  fs.writeFileSync(fixturePath(fileName), content, "utf8");
}

function getAmvDiagnostics(uri: vscode.Uri): vscode.Diagnostic[] {
  return vscode.languages.getDiagnostics(uri).filter((diagnostic) => diagnostic.source === AMV_SOURCE);
}

async function waitForAmvDiagnostics(uri: vscode.Uri): Promise<vscode.Diagnostic[]> {
  return waitFor(() => {
    const diagnostics = getAmvDiagnostics(uri);
    return diagnostics.length > 0 ? diagnostics : undefined;
  });
}

async function waitForNoAmvDiagnostics(uri: vscode.Uri, timeoutMs = 1500): Promise<void> {
  await sleep(timeoutMs);

  const diagnostics = getAmvDiagnostics(uri);
  assert.strictEqual(
    diagnostics.length,
    0,
    `Expected no AMV diagnostics for ${uri.fsPath}, got: ${diagnostics.map((d) => `${String(d.code)}: ${d.message}`).join(", ")}`,
  );
}

async function configureFakeValidator(extensionPath: string): Promise<void> {
  const fakeValidator = path.join(extensionPath, "scripts", "fake-validator.js");
  assert.ok(fs.existsSync(fakeValidator), `fake validator not found: ${fakeValidator}`);

  try {
    fs.chmodSync(fakeValidator, 0o755);
  } catch {
    // Windows does not need POSIX executable bits.
  }

  const cfg = vscode.workspace.getConfiguration("amv");

  await cfg.update("enable", true, vscode.ConfigurationTarget.Workspace);
  await cfg.update("run", "manual", vscode.ConfigurationTarget.Workspace);
  await cfg.update("validator.command", fakeValidator, vscode.ConfigurationTarget.Workspace);
  await cfg.update("validator.args", ["${file}"], vscode.ConfigurationTarget.Workspace);
  await cfg.update("validator.mode", "file", vscode.ConfigurationTarget.Workspace);
  await cfg.update("ruleset.autoDiscover", false, vscode.ConfigurationTarget.Workspace);
  await cfg.update("dependencies.enable", false, vscode.ConfigurationTarget.Workspace);
  await cfg.update("maxProblems", 50, vscode.ConfigurationTarget.Workspace);

  await sleep(500);
}

function resetFixtures(): void {
  writeFixture("openapi.yaml", OPENAPI);
  writeFixture("second-openapi.yaml", SECOND_OPENAPI);
  writeFixture("manual-openapi.yaml", MANUAL_OPENAPI);
  writeFixture("suggestion-openapi.yaml", SUGGESTION_OPENAPI);
  writeFixture("unsupported.json", UNSUPPORTED_JSON);
}

async function openFixture(fileName: string): Promise<vscode.TextDocument> {
  const document = await vscode.workspace.openTextDocument(fixtureUri(fileName));
  await vscode.window.showTextDocument(document);
  return document;
}

async function activateExtension(): Promise<vscode.Extension<unknown>> {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(extension, `Extension not found: ${EXTENSION_ID}`);
  await extension.activate();
  return extension;
}

async function clearWorkspaceSettings(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration("amv");

  await cfg.update("enable", undefined, vscode.ConfigurationTarget.Workspace);
  await cfg.update("run", undefined, vscode.ConfigurationTarget.Workspace);
  await cfg.update("validator.command", undefined, vscode.ConfigurationTarget.Workspace);
  await cfg.update("validator.args", undefined, vscode.ConfigurationTarget.Workspace);
  await cfg.update("validator.mode", undefined, vscode.ConfigurationTarget.Workspace);
  await cfg.update("ruleset.autoDiscover", undefined, vscode.ConfigurationTarget.Workspace);
  await cfg.update("dependencies.enable", undefined, vscode.ConfigurationTarget.Workspace);
  await cfg.update("maxProblems", undefined, vscode.ConfigurationTarget.Workspace);
}

suite("AMV Extension", () => {
  let extensionPath: string;

  suiteSetup(async () => {
    const extension = await activateExtension();
    extensionPath = extension.extensionPath;
  });

  setup(async () => {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    resetFixtures();
    await configureFakeValidator(extensionPath);
  });

  suiteTeardown(async () => {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    resetFixtures();
    await clearWorkspaceSettings();
  });

  test("activates the extension and registers core commands", async () => {
    const extension = await activateExtension();
    assert.strictEqual(extension.isActive, true);

    const commands = await vscode.commands.getCommands(true);

    assert.ok(commands.includes("amv.validateActiveFile"), "Expected amv.validateActiveFile command");
    assert.ok(commands.includes("amv.validateWorkspace"), "Expected amv.validateWorkspace command");
    assert.ok(commands.includes("amv.file.applyAllFixes"), "Expected amv.file.applyAllFixes command");
  });

  test("publishes diagnostics using overridden validator command", async () => {
    const uri = fixtureUri("openapi.yaml");

    await openFixture("openapi.yaml");
    await vscode.commands.executeCommand("amv.validateActiveFile");

    const diagnostics = await waitForAmvDiagnostics(uri);

    assert.ok(diagnostics.length >= 1, "Expected at least one diagnostic");
    assert.ok(
      diagnostics.some((diagnostic) => String(diagnostic.code) === "test-rule"),
      `Expected diagnostic code test-rule, got: ${diagnostics.map((diagnostic) => String(diagnostic.code)).join(", ")}`,
    );
  });

  test("does not publish AMV diagnostics for unsupported files", async () => {
    const uri = fixtureUri("unsupported.json");

    await openFixture("unsupported.json");
    await vscode.commands.executeCommand("amv.validateActiveFile");

    await waitForNoAmvDiagnostics(uri);
  });

  test("does not auto-run validation in manual mode", async () => {
    const uri = fixtureUri("manual-openapi.yaml");

    await openFixture("manual-openapi.yaml");

    await waitForNoAmvDiagnostics(uri);
  });

  test("validates multiple open supported files", async () => {
    const firstUri = fixtureUri("openapi.yaml");
    const secondUri = fixtureUri("second-openapi.yaml");

    await vscode.workspace.openTextDocument(firstUri);
    await vscode.workspace.openTextDocument(secondUri);

    await vscode.commands.executeCommand("amv.validateWorkspace");

    const firstDiagnostics = await waitForAmvDiagnostics(firstUri);
    const secondDiagnostics = await waitForAmvDiagnostics(secondUri);

    assert.ok(
      firstDiagnostics.some((diagnostic) => String(diagnostic.code) === "test-rule"),
      "Expected test-rule diagnostic for first open document",
    );
    assert.ok(
      secondDiagnostics.some((diagnostic) => String(diagnostic.code) === "test-rule"),
      "Expected test-rule diagnostic for second open document",
    );
  });

  test("applies one suggestion-based file fix and revalidates cleanly", async () => {
    const uri = fixtureUri("suggestion-openapi.yaml");

    const document = await openFixture("suggestion-openapi.yaml");

    await vscode.commands.executeCommand("amv.validateActiveFile");

    const diagnostics = await waitForAmvDiagnostics(uri);
    assert.ok(
      diagnostics.some((diagnostic) => String(diagnostic.code) === "test-suggestion-rule"),
      `Expected diagnostic code test-suggestion-rule, got: ${diagnostics.map((diagnostic) => String(diagnostic.code)).join(", ")}`,
    );

    await vscode.commands.executeCommand("amv.file.applyAllFixes", uri.toString());

    await waitFor(() => {
      const text = document.getText();
      return text.includes('description: "Better description"') ? true : undefined;
    });

    assert.ok(
      document.getText().includes('description: "Better description"'),
      "Expected suggestion fix to preserve quotes and replace the description value",
    );

    await document.save();

    await vscode.commands.executeCommand("amv.validateActiveFile");

    await waitFor(() => {
      const currentDiagnostics = getAmvDiagnostics(uri);
      return currentDiagnostics.length === 0 ? true : undefined;
    });
  });
});
