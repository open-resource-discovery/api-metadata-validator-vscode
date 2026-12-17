import * as fs from "fs/promises";

import type { AgentLlmConfig, AgentValidateTextResult, ValidatorFinding } from "../../../../shared/src/types";
import { validateAgentTextDirect } from "./validateAgentTextCore";

export interface ApplyAmvFixesRequest {
  workspaceRoot?: string;
  pkgName?: string;
  ignoreOverrides?: boolean;
  quiet?: boolean;
  filePath?: string;
  text?: string;
  languageId?: string;
  ruleset?: string;
  llmConfig?: AgentLlmConfig;
  maxProblems?: number;
  codes?: string[];
  writeToFile?: boolean;
}

export interface AppliedFixInfo {
  code: string;
  message: string;
  title?: string | null;
  range: ValidatorFinding["range"];
  replacementText: string;
}

export interface SkippedFixInfo {
  code: string;
  message: string;
  range: ValidatorFinding["range"];
  reason: string;
}

export interface ApplyAmvFixesResult {
  updatedText: string;
  fileWritten: boolean;
  appliedCount: number;
  skippedCount: number;
  appliedFixes: AppliedFixInfo[];
  skippedFixes: SkippedFixInfo[];
  beforeValidation: AgentValidateTextResult;
  afterValidation: AgentValidateTextResult;
}

type CandidateEdit = {
  finding: ValidatorFinding;
  startOffset: number;
  endOffset: number;
  replacementText: string;
};

function buildLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function positionToOffset(lineStarts: number[], textLength: number, line: number, character: number): number {
  const safeLine = clamp(Math.floor(line), 0, Math.max(0, lineStarts.length - 1));
  const lineStart = lineStarts[safeLine] ?? 0;
  const nextLineStart = safeLine + 1 < lineStarts.length ? lineStarts[safeLine + 1] : textLength;
  const lineLength = Math.max(0, nextLineStart - lineStart);
  return clamp(lineStart + Math.max(0, Math.floor(character)), lineStart, lineStart + lineLength);
}

async function resolveSourceText(filePath?: string, text?: string): Promise<string> {
  if (typeof text === "string") {
    return text;
  }

  const resolvedPath = String(filePath ?? "").trim();
  if (!resolvedPath) {
    throw new Error("Provide either text or filePath for the API Metadata Validator fixes tool.");
  }

  return await fs.readFile(resolvedPath, "utf8");
}

function normalizeCodes(codes?: string[]): Set<string> | null {
  if (!Array.isArray(codes) || codes.length === 0) {
    return null;
  }

  const values = codes.map((code) => String(code ?? "").trim()).filter((code) => code.length > 0);

  return values.length > 0 ? new Set(values) : null;
}

function toAppliedFixInfo(finding: ValidatorFinding, replacementText: string): AppliedFixInfo {
  const range = finding.suggestion?.range ?? finding.range;

  return {
    code: finding.code,
    message: finding.message,
    title: finding.suggestion?.title ?? null,
    range,
    replacementText,
  };
}

function toSkippedFixInfo(finding: ValidatorFinding, reason: string): SkippedFixInfo {
  const range = finding.suggestion?.range ?? finding.range;

  return {
    code: finding.code,
    message: finding.message,
    range,
    reason,
  };
}

function buildCandidateEdits(text: string, findings: ValidatorFinding[]): CandidateEdit[] {
  const lineStarts = buildLineStarts(text);

  return findings
    .filter((finding) => !!finding.suggestion?.replacementText)
    .map((finding) => {
      const range = finding.suggestion?.range ?? finding.range;
      const startOffset = positionToOffset(lineStarts, text.length, range.start.line, range.start.character);
      const endOffset = positionToOffset(lineStarts, text.length, range.end.line, range.end.character);

      return {
        finding,
        startOffset: Math.min(startOffset, endOffset),
        endOffset: Math.max(startOffset, endOffset),
        replacementText: String(finding.suggestion?.replacementText ?? ""),
      };
    })
    .sort((a, b) => {
      if (b.startOffset !== a.startOffset) return b.startOffset - a.startOffset;
      return b.endOffset - a.endOffset;
    });
}

function applyCandidateEdits(
  text: string,
  findings: ValidatorFinding[],
): {
  updatedText: string;
  appliedFixes: AppliedFixInfo[];
  skippedFixes: SkippedFixInfo[];
} {
  const candidates = buildCandidateEdits(text, findings);
  const appliedFixes: AppliedFixInfo[] = [];
  const skippedFixes: SkippedFixInfo[] = [];

  let updatedText = text;
  let previousAppliedStart = Number.POSITIVE_INFINITY;
  const seen = new Set<string>();

  for (const candidate of candidates) {
    const key = [candidate.finding.code, candidate.startOffset, candidate.endOffset, candidate.replacementText].join(
      "::",
    );

    if (seen.has(key)) {
      skippedFixes.push(toSkippedFixInfo(candidate.finding, "Duplicate suggestion skipped."));
      continue;
    }

    if (candidate.endOffset > previousAppliedStart) {
      skippedFixes.push(toSkippedFixInfo(candidate.finding, "Overlapping suggestion skipped."));
      continue;
    }

    updatedText =
      updatedText.slice(0, candidate.startOffset) + candidate.replacementText + updatedText.slice(candidate.endOffset);

    previousAppliedStart = candidate.startOffset;
    seen.add(key);
    appliedFixes.push(toAppliedFixInfo(candidate.finding, candidate.replacementText));
  }

  return {
    updatedText,
    appliedFixes,
    skippedFixes,
  };
}

export async function applyAmvSuggestionFixes(request: ApplyAmvFixesRequest): Promise<ApplyAmvFixesResult> {
  const filePath = String(request.filePath ?? "").trim() || undefined;
  const writeToFile = !!request.writeToFile;

  if (writeToFile && !filePath) {
    throw new Error("writeToFile=true requires filePath.");
  }

  const sourceText = await resolveSourceText(filePath, request.text);

  const beforeValidation = await validateAgentTextDirect({
    workspaceRoot: request.workspaceRoot,
    pkgName: request.pkgName,
    ignoreOverrides: request.ignoreOverrides,
    quiet: request.quiet,
    params: {
      uri: filePath ? `file://${filePath.replace(/\\/g, "/")}` : null,
      documentFsPath: filePath,
      documentText: sourceText,
      languageId: request.languageId,
      ruleset: request.ruleset,
      llmConfig: request.llmConfig,
      maxProblems: request.maxProblems,
    },
  });

  const selectedCodes = normalizeCodes(request.codes);
  const selectedFindings = beforeValidation.findings.filter((finding) => {
    if (!finding.suggestion?.replacementText) {
      return false;
    }

    if (!selectedCodes) {
      return true;
    }

    return selectedCodes.has(finding.code);
  });

  if (selectedFindings.length === 0) {
    return {
      updatedText: sourceText,
      fileWritten: false,
      appliedCount: 0,
      skippedCount: 0,
      appliedFixes: [],
      skippedFixes: [],
      beforeValidation,
      afterValidation: beforeValidation,
    };
  }

  const { updatedText, appliedFixes, skippedFixes } = applyCandidateEdits(sourceText, selectedFindings);

  if (writeToFile && filePath && updatedText !== sourceText) {
    await fs.writeFile(filePath, updatedText, "utf8");
  }

  const afterValidation =
    updatedText === sourceText
      ? beforeValidation
      : await validateAgentTextDirect({
          workspaceRoot: request.workspaceRoot,
          pkgName: request.pkgName,
          ignoreOverrides: request.ignoreOverrides,
          quiet: request.quiet,
          params: {
            uri: filePath ? `file://${filePath.replace(/\\/g, "/")}` : null,
            documentFsPath: filePath,
            documentText: updatedText,
            languageId: request.languageId,
            ruleset: request.ruleset,
            llmConfig: request.llmConfig,
            maxProblems: request.maxProblems,
          },
        });

  return {
    updatedText,
    fileWritten: !!(writeToFile && filePath && updatedText !== sourceText),
    appliedCount: appliedFixes.length,
    skippedCount: skippedFixes.length,
    appliedFixes,
    skippedFixes,
    beforeValidation,
    afterValidation,
  };
}
