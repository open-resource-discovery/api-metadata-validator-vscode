import * as fs from "fs";
import * as path from "path";
import { URI } from "vscode-uri";

import type { AmvSettings, ResolvedValidator, ValidatorFinding } from "../../../shared/src/types";
import { parseValidatorJson } from "./outputParser";
import {
  buildAmvArgs,
  buildCliInvocation,
  createTempValidationFile,
  execCommand,
  sanitizeExtraArgs,
  substArgs,
} from "./cli";
import { extHintFrom, findingsFromAmvResult, findingsFromApiResult } from "./findings";
import { loadAmvApi, loadValidatorApi } from "./moduleLoader";
import { loadRulesetMetadata } from "./rulesetMetadata";

const PRODUCT_NAME = "API Metadata Validator";

export { loadRulesetMetadata };

function realPathSync(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

function restoreDocumentSource(findings: ValidatorFinding[], tempFile: string, document: string, cwd: string) {
  const tempUri = URI.file(tempFile).toString();
  // Resolve the real path of tempFile once — on macOS /var is a symlink to /private/var,
  // so paths produced by os.tmpdir() and fs.realpathSync() may differ.
  const tempFileReal = realPathSync(tempFile);
  for (const finding of findings) {
    const resolved = path.resolve(cwd, finding.source);
    if (finding.source === tempUri || resolved === tempFile || realPathSync(resolved) === tempFileReal) {
      finding.source = document;
    }
  }
}

function buildValidateOptions(settings: AmvSettings): { ai: NonNullable<AmvSettings["validator"]["ai"]> } | undefined {
  const ai = settings.validator.ai;
  if (!ai?.provider || !ai?.model) return undefined;

  return { ai };
}

export async function runValidation(params: {
  settings: AmvSettings;
  validator: ResolvedValidator;
  workspaceRoot?: string;
  documentUri: string;
  documentFsPath?: string;
  documentText: string;
  resolvedRuleset?: string;
  forceMode?: "file" | "tempFile";
}): Promise<ValidatorFinding[]> {
  const { settings, validator, workspaceRoot, documentFsPath, documentText, resolvedRuleset, forceMode } = params;

  const ruleset = resolvedRuleset ?? settings.rulesetFile ?? "";
  const cwd = workspaceRoot;

  const mode = forceMode ?? settings.validator.mode;
  const fallbackSource = documentFsPath ?? params.documentUri;
  const validateOptions = buildValidateOptions(settings);

  const explicitCommand = !!settings.validator.command;
  const requiresPackage = settings.validator.packageApiOnlyProfiles?.includes(ruleset) === true;
  const pkgName =
    settings.validator.internalPackage ?? settings.validator.publicPackage ?? "@sap/api-metadata-validator";

  if (!explicitCommand && mode !== "file") {
    const api = await loadAmvApi(workspaceRoot, pkgName, documentFsPath);

    if (api?.validateText) {
      const rulesetArg = ruleset && ruleset.length > 0 ? ruleset : undefined;
      const extHint = extHintFrom(documentFsPath, params.documentUri);

      try {
        const result = await api.validateText(
          documentText,
          rulesetArg,
          requiresPackage || !!settings.validator.ignoreOverrides,
          extHint,
          !!settings.validator.quiet,
          validateOptions,
        );

        const findings = findingsFromAmvResult(api, result, fallbackSource);

        return findings.slice(0, settings.maxProblems);
      } catch (error) {
        console.error(
          `[AMV EXT DEBUG] runValidation:validateText failed ${
            error instanceof Error ? (error.stack ?? error.message) : String(error)
          }`,
        );
        // Some formats may not be supported by validateText
        // Fall back to file/tempFile validation below.
      }
    }
  }

  let fileToValidate = documentFsPath ?? "";
  let tmpFile: string | null = null;
  let tmpFileCleanup: (() => void) | null = null;

  if (mode === "tempFile") {
    const tempFile = createTempValidationFile(documentText, documentFsPath);
    fileToValidate = tempFile.filePath;
    tmpFile = tempFile.filePath;
    tmpFileCleanup = tempFile.cleanup;
  }

  try {
    const api = explicitCommand ? null : await loadValidatorApi(workspaceRoot, pkgName, documentFsPath);

    if (api) {
      try {
        const rulesetArg = ruleset && ruleset.length > 0 ? ruleset : undefined;

        const result = await api.validateFile(
          fileToValidate,
          rulesetArg,
          requiresPackage || !!settings.validator.ignoreOverrides,
          !!settings.validator.quiet,
          validateOptions,
        );

        const findings = findingsFromApiResult(api, result, fallbackSource);

        if (tmpFile && documentFsPath) {
          restoreDocumentSource(findings, tmpFile, documentFsPath, cwd ?? process.cwd());
        }

        return findings.slice(0, settings.maxProblems);
      } catch (err) {
        console.error(
          `[AMV EXT DEBUG] runValidation:validateFile failed ${
            err instanceof Error ? (err.stack ?? err.message) : String(err)
          }`,
        );
        const msg = err instanceof Error ? err.message : String(err);
        return [
          {
            code: "amv-validator-exec-failed",
            message: `${PRODUCT_NAME} failed: ${msg}`,
            severity: "error",
            source: fallbackSource,
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
          },
        ];
      }
    }

    if (requiresPackage) {
      return [
        {
          code: "amv-ai-package-api-unavailable",
          message: `${PRODUCT_NAME} requires the installed package API to validate the selected profile "${ruleset}".`,
          severity: "error",
          source: fallbackSource,
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
        },
      ];
    }

    const templated = substArgs(settings.validator.args ?? [], { file: fileToValidate, ruleset }).filter(
      (a) => a.length > 0,
    );

    const extra = sanitizeExtraArgs(templated, fileToValidate);

    const args = buildAmvArgs({
      settings,
      file: fileToValidate,
      ruleset,
      extra,
    });

    const invocation = buildCliInvocation(validator.commandPath, args);
    const { stdout, stderr, code } = await execCommand(invocation.cmd, invocation.argv, cwd);

    const output = stdout.trim().length > 0 ? stdout.trim() : stderr.trim();

    if (!output) {
      const err = stderr.trim();
      const exitInfo = code === null ? "" : ` Exit code: ${code}.`;
      return [
        {
          code: "amv-validator-failed",
          message: err
            ? `${PRODUCT_NAME} produced no output.${exitInfo} STDERR: ${err}`
            : `${PRODUCT_NAME} produced no output.${exitInfo}`,
          severity: "error",
          source: fallbackSource,
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
        },
      ];
    }

    const findings = parseValidatorJson(output, fallbackSource);
    for (const finding of findings) {
      if (finding.source && !path.isAbsolute(finding.source) && !/^[a-z][a-z0-9+.-]*:/i.test(finding.source)) {
        finding.source = path.resolve(cwd ?? process.cwd(), finding.source);
      }
    }

    if (tmpFile && documentFsPath) {
      restoreDocumentSource(findings, tmpFile, documentFsPath, cwd ?? process.cwd());
    }

    return findings.slice(0, settings.maxProblems);
  } finally {
    if (tmpFileCleanup) {
      try {
        tmpFileCleanup();
      } catch {
        // ignore cleanup errors
      }
    }
  }
}
