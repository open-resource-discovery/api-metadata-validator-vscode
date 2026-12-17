import type { UiIssue, UiSeverity } from "../state/issuesStore";
import type { DocumentMeta, RulesetMetadataPayload, RulesetRuleItem, RuleSeverityKey } from "../../../shared/src/types";
import type { AgentSettingsState } from "../agent/config/config";

export type VisibleSeverity = Exclude<UiSeverity, "hint">;

export type SeverityCounts = {
  error: number;
  warn: number;
  info: number;
  total: number;
  fixable: number;
};

export type PlaygroundRulesState = {
  availableRulesets?: string[];
  isLoading: boolean;
  error: string | null;
  items: RulesetRuleItem[];
};

export type { RuleSeverityKey } from "../../../shared/src/types";

export type LoadRulesetMetadata = (params: {
  uri: string | null;
  ruleset: string;
}) => Promise<RulesetMetadataPayload | null>;

export type PlaygroundViewState = {
  activeUri: string | null;
  activeLabel: string | null;
  meta: DocumentMeta | null;
  policyOptions: Array<{ id: string; label: string }>;
  selectedPolicy: string;

  issues: UiIssue[];
  counts: SeverityCounts;
  validation: {
    hasActiveFile: boolean;
    isSupported: boolean;
    hasResult: boolean;
    isValid: boolean;
    unfilteredTotal: number;
    unfilteredFixable: number;
  };

  rules: PlaygroundRulesState & {
    counts: Record<RuleSeverityKey, number>;
    enabledSeverities: RuleSeverityKey[];
    query: string;
  };

  filter: {
    severities: Record<VisibleSeverity, boolean>;
    fixableOnly: boolean;
    query: string;
  };

  page: "details" | "agentSettings";
  agentSettings: AgentSettingsState | null;
  uiMessage: string | null;
};

const PUBLIC_POLICIES = new Map([
  ["sap:core:v1", "SAP Core v1 (Stable, recommended)"],
  ["sap:core:v2", "SAP Core v2"],
  ["sap:base:v1", "SAP Base v1"],
  ["sap:dp:v1", "SAP DP v1"],
]);

export function getPolicyOptions(
  selected: string,
  available?: readonly string[],
): Array<{ id: string; label: string }> {
  const ids = new Set(available?.length ? available : PUBLIC_POLICIES.keys());
  if (selected) ids.add(selected);
  return [...ids].map((id) => ({ id, label: PUBLIC_POLICIES.get(id) ?? id }));
}

export function countIssues(list: UiIssue[]): SeverityCounts {
  const c: SeverityCounts = { error: 0, warn: 0, info: 0, total: 0, fixable: 0 };

  for (const i of list) {
    if (i.severity === "hint") continue;

    c.total++;
    if (i.suggestion?.replacementText) c.fixable++;

    if (i.severity === "error") c.error++;
    else if (i.severity === "warn") c.warn++;
    else c.info++;
  }

  return c;
}
