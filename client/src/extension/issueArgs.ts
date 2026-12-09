import type { UiIssue } from "../state/issuesStore";

type RangeLike = {
  start: { line: number; character: number };
  end: { line: number; character: number };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRangeLike(value: unknown): value is RangeLike {
  if (!isRecord(value)) return false;

  const start = value.start;
  const end = value.end;

  if (!isRecord(start) || !isRecord(end)) return false;

  return (
    typeof start.line === "number" &&
    typeof start.character === "number" &&
    typeof end.line === "number" &&
    typeof end.character === "number"
  );
}

function isUiIssue(value: unknown): value is UiIssue {
  if (!isRecord(value)) return false;

  return (
    typeof value.id === "string" &&
    typeof value.rootUri === "string" &&
    typeof value.sourceUri === "string" &&
    typeof value.code === "string" &&
    typeof value.message === "string" &&
    typeof value.severity === "string" &&
    isRangeLike(value.range)
  );
}

export function getIssueFromArg(arg: unknown): UiIssue | undefined {
  if (!arg) return undefined;

  if (isRecord(arg) && "issue" in arg && isUiIssue(arg.issue)) {
    return arg.issue;
  }

  if (isUiIssue(arg)) {
    return arg;
  }

  return undefined;
}

export function getFileUriFromArg(arg: unknown): string | undefined {
  if (!arg) return undefined;
  if (typeof arg === "string") return arg;

  if (isRecord(arg) && typeof arg.fileUri === "string") {
    return arg.fileUri;
  }

  const issue = getIssueFromArg(arg);
  return issue?.sourceUri;
}

export function getRuleIdFromArg(arg: unknown): string | undefined {
  if (!arg) return undefined;

  if (isRecord(arg) && typeof arg.ruleId === "string") {
    return arg.ruleId;
  }

  const issue = getIssueFromArg(arg);
  return issue?.code;
}
