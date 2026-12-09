import * as fs from "fs";
import * as path from "path";
import { spawn } from "child_process";
import * as tmp from "tmp";

import type { AmvSettings } from "../../../shared/src/types";

export function substArgs(args: string[], vars: Record<string, string>): string[] {
  return args.map((a) => {
    const withFile = a.split("${file}").join(vars.file ?? "");
    return withFile.split("${ruleset}").join(vars.ruleset ?? "");
  });
}

function removeFlagWithValue(args: string[], flags: string[]): string[] {
  const out: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (flags.includes(a)) {
      i++;
      continue;
    }
    out.push(a);
  }

  return out;
}

function removeFlag(args: string[], flags: string[]): string[] {
  return args.filter((a) => !flags.includes(a));
}

export function sanitizeExtraArgs(args: string[], fileToValidate: string): string[] {
  let out = args.filter((a) => a && a !== fileToValidate);

  out = removeFlagWithValue(out, ["--format", "-f"]);
  out = removeFlagWithValue(out, ["--output", "-o"]);

  out = removeFlagWithValue(out, ["--ruleset", "-r"]);
  out = removeFlagWithValue(out, ["--fail-severity", "-s"]);
  out = removeFlag(out, ["--ignore-overrides", "-i"]);
  out = removeFlag(out, ["--quiet", "-q"]);

  return out;
}

export function buildAmvArgs(params: {
  settings: AmvSettings;
  file: string;
  ruleset?: string;
  extra?: string[];
}): string[] {
  const { settings, file, ruleset, extra } = params;

  const args: string[] = ["--format", "json"];

  if (ruleset) args.push("--ruleset", ruleset);

  if (settings.validator.failSeverity) {
    args.push("--fail-severity", settings.validator.failSeverity);
  }
  if (settings.validator.ignoreOverrides) args.push("--ignore-overrides");
  if (settings.validator.quiet) args.push("--quiet");

  if (extra?.length) args.push(...extra);

  args.push(file);
  return args;
}

function quoteForCmd(arg: string): string {
  return `"${String(arg).replace(/"/g, '\\"')}"`;
}

export async function execCommand(
  cmd: string,
  args: string[],
  cwd?: string,
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return await new Promise((resolve) => {
    const isWin = process.platform === "win32";
    const isCmd = isWin && /\.(cmd|bat)$/i.test(cmd);

    const spawnCmd = isCmd ? "cmd.exe" : cmd;
    const spawnArgs = isCmd ? ["/d", "/s", "/c", [quoteForCmd(cmd), ...args.map(quoteForCmd)].join(" ")] : args;

    const p = spawn(spawnCmd, spawnArgs, { cwd, stdio: ["ignore", "pipe", "pipe"] });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const done = (code: number | null) => {
      if (settled) return;
      settled = true;
      resolve({ stdout, stderr, code });
    };

    p.stdout.on("data", (d) => {
      stdout += d.toString();
    });

    p.stderr.on("data", (d) => {
      stderr += d.toString();
    });

    p.on("error", (err) => {
      stderr += `\n${err instanceof Error ? err.message : String(err)}`;
      done(null);
    });

    p.on("close", (code) => done(code));
  });
}

export function buildCliInvocation(commandPath: string, args: string[]): { cmd: string; argv: string[] } {
  const ext = path.extname(commandPath).toLowerCase();

  if (ext === ".js" || ext === ".cjs" || ext === ".mjs") {
    return {
      cmd: process.execPath,
      argv: [commandPath, ...args],
    };
  }

  return {
    cmd: commandPath,
    argv: args,
  };
}

export function createTempValidationFile(
  documentText: string,
  documentFsPath?: string,
): {
  filePath: string;
  cleanup: () => void;
} {
  const ext = documentFsPath ? path.extname(documentFsPath) : ".yaml";

  try {
    const tempFile = tmp.fileSync({
      mode: 0o644,
      prefix: "amv-vscode-",
      postfix: ext,
      discardDescriptor: true,
      keep: false,
    });

    fs.writeFileSync(tempFile.name, documentText, { encoding: "utf8" });

    return {
      filePath: tempFile.name,
      cleanup: () => {
        tempFile.removeCallback();
      },
    };
  } catch {
    throw new Error("Failed to save input string to a temporary file");
  }
}
