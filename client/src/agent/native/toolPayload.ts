import type { AgentValidateTextResult, ValidatorFinding } from "../../../../shared/src/types";

export function toToolFinding(finding: ValidatorFinding) {
  return {
    code: finding.code,
    severity: finding.severity,
    message: finding.message,
    path: finding.path ?? null,
    range: finding.range,
    documentationUrl: finding.documentationUrl ?? null,
    suggestion: finding.suggestion
      ? {
          title: finding.suggestion.title ?? null,
          replacementText: finding.suggestion.replacementText,
          range: finding.suggestion.range ?? null,
        }
      : null,
  };
}

export function buildToolPayload(result: AgentValidateTextResult) {
  return {
    valid: result.valid,
    ruleset: result.rulesetResolved ?? null,
    aiEnabled: result.aiEnabled,
    summary: result.summary,
    message: result.message ?? null,
    nextStep: result.valid
      ? "Validation passed. No API Metadata Validator errors remain."
      : "Fix the reported findings and run validate_api_metadata again until summary.error is 0.",
    findings: result.findings.map(toToolFinding),
  };
}
