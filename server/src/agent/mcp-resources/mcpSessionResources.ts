import { getSessionState } from "./mcpSessionState";
import { MAX_HISTORY_ENTRIES_IN_RESOURCE, capArray } from "../mcp/mcpPayloadLimits";

export function stringifySessionJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function buildSessionOverviewMarkdown(): string {
  return [
    "# API Metadata Validator Session Context",
    "",
    "This resource layer exposes the most recent API Metadata Validator MCP activity for the current server session.",
    "",
    "Available session resources:",
    "- `api-metadata-validator://session/current`",
    "- `api-metadata-validator://session/history`",
    "",
    "Purpose:",
    "- reduce repeated context reconstruction in longer repair loops",
    "- expose the latest validation / fix / assist state as read-only context",
    "",
    "Important:",
    "- session context is in-memory and scoped to the running MCP server session",
    "- final correctness is still decided by `validate_api_metadata`",
  ].join("\n");
}

export function buildCurrentSessionJson() {
  const state = getSessionState();

  return {
    latestValidation: state.latestValidation,
    latestFixes: state.latestFixes,
    latestSampling: state.latestSampling,
    latestElicitation: state.latestElicitation,
  };
}

export function buildSessionHistoryJson() {
  const state = getSessionState();
  const historyCap = capArray(state.history, MAX_HISTORY_ENTRIES_IN_RESOURCE);

  return {
    totalEntries: state.history.length,
    returnedEntries: historyCap.items.length,
    truncated: historyCap.truncated,
    history: historyCap.items,
  };
}
