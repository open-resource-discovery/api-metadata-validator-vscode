import * as path from "path";
import { URI } from "vscode-uri";

import type {
  AgentValidateTextParams,
  AgentValidateTextResult,
  AgentValidationSummary,
  ValidatorFinding,
} from "../../../../shared/src/types";
import { createTempValidationFile } from "../../validator/cli";
import { extHintFrom, findingsFromAmvResult, findingsFromApiResult } from "../../validator/findings";
import { loadAmvApi, loadValidatorApi } from "../../validator/moduleLoader";

export interface AgentValidationCoreRequest {
  workspaceRoot?: string;
  pkgName?: string;
  ignoreOverrides?: boolean;
  quiet?: boolean;
  params: AgentValidateTextParams;
}

function buildSummary(findings: ValidatorFinding[]): AgentValidationSummary {
  const summary: AgentValidationSummary = {
    total: findings.length,
    error: 0,
    warn: 0,
    info: 0,
    hint: 0,
    fixable: 0,
  };

  for (const finding of findings) {
    if (finding.severity === "error") summary.error++;
    else if (finding.severity === "warn") summary.warn++;
    else if (finding.severity === "info") summary.info++;
    else summary.hint++;

    if (finding.suggestion?.replacementText) {
      summary.fixable++;
    }
  }

  return summary;
}

function getSourcePath(params: AgentValidateTextParams): string | undefined {
  if (params.documentFsPath) return params.documentFsPath;

  if (params.uri) {
    const parsed = URI.parse(params.uri);
    if (parsed.scheme === "file") {
      return parsed.fsPath;
    }
  }

  return undefined;
}

function resolveWorkspaceRoot(explicitRoot?: string, documentFsPath?: string): string {
  if (explicitRoot?.trim()) return explicitRoot.trim();
  if (documentFsPath?.trim()) return path.dirname(documentFsPath);

  const cwd = process.cwd();
  if (cwd?.trim()) return cwd;

  throw new Error("No workspace root could be resolved for API Metadata Validator validation.");
}

function capFindings(findings: ValidatorFinding[], maxProblems?: number): ValidatorFinding[] {
  const max =
    typeof maxProblems === "number" && Number.isFinite(maxProblems) && maxProblems > 0
      ? Math.min(Math.floor(maxProblems), 200)
      : findings.length;

  return findings.slice(0, max);
}

export async function validateAgentTextDirect(request: AgentValidationCoreRequest): Promise<AgentValidateTextResult> {
  const { ignoreOverrides = false, quiet = false, params } = request;

  if (!params.documentText?.trim()) {
    throw new Error("No API metadata text was provided for validation.");
  }

  const workspaceRoot = resolveWorkspaceRoot(request.workspaceRoot, params.documentFsPath);
  const pkgName = request.pkgName?.trim() || "@sap/api-metadata-validator";

  const fallbackSource = params.documentFsPath ?? params.uri ?? "api-metadata-validator://agent-input";
  const rulesetArg = params.ruleset?.trim() ? params.ruleset.trim() : undefined;
  const validateOptions = params.llmConfig ? { ai: params.llmConfig } : undefined;

  const amvApi = await loadAmvApi(workspaceRoot, pkgName, params.documentFsPath);
  if (amvApi?.validateText) {
    try {
      const result = await amvApi.validateText(
        params.documentText,
        rulesetArg,
        ignoreOverrides,
        extHintFrom(params.documentFsPath, params.uri ?? undefined),
        quiet,
        validateOptions,
      );

      const findings = capFindings(findingsFromAmvResult(amvApi, result, fallbackSource), params.maxProblems);
      const summary = buildSummary(findings);

      return {
        valid: summary.error === 0,
        rulesetResolved: rulesetArg,
        findings,
        summary,
        aiEnabled: !!params.llmConfig,
      };
    } catch (error) {
      console.error(
        `[AMV EXT DEBUG] validateAgentTextDirect:validateText failed ${
          error instanceof Error ? (error.stack ?? error.message) : String(error)
        }`,
      );
      // fall through to file-based API
    }
  }

  const validatorApi = await loadValidatorApi(workspaceRoot, pkgName, params.documentFsPath);
  if (!validatorApi?.validateFile) {
    throw new Error("The API Metadata Validator package API could not be loaded from the workspace.");
  }

  const tempFile = createTempValidationFile(params.documentText, getSourcePath(params));

  try {
    const result = await validatorApi.validateFile(
      tempFile.filePath,
      rulesetArg,
      ignoreOverrides,
      quiet,
      validateOptions,
    );

    const findings = capFindings(findingsFromApiResult(validatorApi, result, fallbackSource), params.maxProblems);
    const summary = buildSummary(findings);

    return {
      valid: summary.error === 0,
      rulesetResolved: rulesetArg,
      findings,
      summary,
      aiEnabled: !!params.llmConfig,
    };
  } finally {
    try {
      tempFile.cleanup();
    } catch {
      // ignore cleanup errors
    }
  }
}
