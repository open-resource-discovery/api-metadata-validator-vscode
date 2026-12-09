const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { requireDist } = require("./helpers/loadDist");
const { createTempWorkspace } = require("./helpers/tempWorkspace");

const { resolveValidator } = requireDist("server", "validator", "validatorResolver.js");

function platformBinName(name) {
  return process.platform === "win32" ? `${name}.cmd` : name;
}

suite("validator resolver contracts", () => {
  test("uses explicit override command first", async () => {
    const resolved = await resolveValidator({
      workspaceRoot: "/repo",
      preferWorkspace: true,
      overrideCommand: "/custom/validator",
      candidates: ["api-metadata-validator"],
    });

    assert.deepStrictEqual(resolved, {
      kind: "override",
      commandPath: "/custom/validator",
    });
  });

  test("resolves workspace validator when preferred", async () => {
    const workspaceRoot = createTempWorkspace("amv-validator-resolver-");
    const binDir = path.join(workspaceRoot, "node_modules", ".bin");
    fs.mkdirSync(binDir, { recursive: true });

    const localBin = path.join(binDir, platformBinName("api-metadata-validator"));
    fs.writeFileSync(localBin, "", "utf8");

    const resolved = await resolveValidator({
      workspaceRoot,
      preferWorkspace: true,
      overrideCommand: null,
      candidates: ["api-metadata-validator"],
    });

    assert.deepStrictEqual(resolved, {
      kind: "workspace",
      commandPath: localBin,
    });
  });

  test("returns null when no override, workspace binary, or global candidate exists", async () => {
    const resolved = await resolveValidator({
      workspaceRoot: undefined,
      preferWorkspace: true,
      overrideCommand: null,
      candidates: ["definitely-not-existing-amv-validator-command"],
    });

    assert.strictEqual(resolved, null);
  });
});
