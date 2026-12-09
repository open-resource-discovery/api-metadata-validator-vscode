type SessionValidationSnapshot = {
  kind: "validation";
  createdAt: string;
  sourceFilePath: string | null;
  resolvedFilePath: string | null;
  resolvedWorkspaceRoot: string | null;
  ruleset: string | null;
  valid: boolean;
  summary: {
    total: number;
    error: number;
    warn: number;
    info: number;
    hint: number;
    fixable: number;
  };
  message: string | null;
  relatedResources: Array<{
    uri: string;
    name: string;
    title: string;
    description: string | null;
    mimeType: string | null;
  }>;
};

type SessionFixSnapshot = {
  kind: "fixes";
  createdAt: string;
  sourceFilePath: string | null;
  resolvedFilePath: string | null;
  resolvedWorkspaceRoot: string | null;
  ruleset: string | null;
  fileWritten: boolean;
  appliedCount: number;
  skippedCount: number;
  beforeValidation: {
    valid: boolean;
    summary: {
      total: number;
      error: number;
      warn: number;
      info: number;
      hint: number;
      fixable: number;
    };
  };
  afterValidation: {
    valid: boolean;
    summary: {
      total: number;
      error: number;
      warn: number;
      info: number;
      hint: number;
      fixable: number;
    };
  };
  relatedResources: Array<{
    uri: string;
    name: string;
    title: string;
    description: string | null;
    mimeType: string | null;
  }>;
};

type SessionSamplingSnapshot = {
  kind: "sampling";
  createdAt: string;
  resolvedFilePath: string | null;
  resolvedWorkspaceRoot: string | null;
  ruleset: string | null;
  documentType: string | null;
  supported: boolean;
  validationSummary: {
    total: number;
    error: number;
    warn: number;
    info: number;
    hint: number;
    fixable: number;
  };
  relatedResources: Array<{
    uri: string;
    name: string;
    title: string;
    description: string | null;
    mimeType: string | null;
  }>;
  sampling: {
    supported: boolean;
    model: string | null;
    stopReason: string | null;
    text: string | null;
    error: string | null;
  };
};

type SessionElicitationSnapshot = {
  kind: "elicitation";
  createdAt: string;
  resolvedFilePath: string | null;
  resolvedWorkspaceRoot: string | null;
  ruleset: string | null;
  documentType: string | null;
  supported: boolean;
  validationSummary: {
    total: number;
    error: number;
    warn: number;
    info: number;
    hint: number;
    fixable: number;
  };
  relatedResources: Array<{
    uri: string;
    name: string;
    title: string;
    description: string | null;
    mimeType: string | null;
  }>;
  elicitation: {
    supported: boolean;
    action: "accept" | "decline" | "cancel" | null;
    content: Record<string, string | number | boolean | string[]> | null;
    error: string | null;
  };
};

export type SessionSnapshot =
  SessionValidationSnapshot | SessionFixSnapshot | SessionSamplingSnapshot | SessionElicitationSnapshot;

const MAX_HISTORY = 12;

const state = {
  latestValidation: null as SessionValidationSnapshot | null,
  latestFixes: null as SessionFixSnapshot | null,
  latestSampling: null as SessionSamplingSnapshot | null,
  latestElicitation: null as SessionElicitationSnapshot | null,
  history: [] as SessionSnapshot[],
};

function pushHistory(entry: SessionSnapshot): void {
  state.history.unshift(entry);
  if (state.history.length > MAX_HISTORY) {
    state.history.length = MAX_HISTORY;
  }
}

export function recordValidationSnapshot(
  snapshot: Omit<SessionValidationSnapshot, "kind" | "createdAt">,
): SessionValidationSnapshot {
  const entry: SessionValidationSnapshot = {
    kind: "validation",
    createdAt: new Date().toISOString(),
    ...snapshot,
  };

  state.latestValidation = entry;
  pushHistory(entry);
  return entry;
}

export function recordFixSnapshot(snapshot: Omit<SessionFixSnapshot, "kind" | "createdAt">): SessionFixSnapshot {
  const entry: SessionFixSnapshot = {
    kind: "fixes",
    createdAt: new Date().toISOString(),
    ...snapshot,
  };

  state.latestFixes = entry;
  pushHistory(entry);
  return entry;
}

export function recordSamplingSnapshot(
  snapshot: Omit<SessionSamplingSnapshot, "kind" | "createdAt">,
): SessionSamplingSnapshot {
  const entry: SessionSamplingSnapshot = {
    kind: "sampling",
    createdAt: new Date().toISOString(),
    ...snapshot,
  };

  state.latestSampling = entry;
  pushHistory(entry);
  return entry;
}

export function recordElicitationSnapshot(
  snapshot: Omit<SessionElicitationSnapshot, "kind" | "createdAt">,
): SessionElicitationSnapshot {
  const entry: SessionElicitationSnapshot = {
    kind: "elicitation",
    createdAt: new Date().toISOString(),
    ...snapshot,
  };

  state.latestElicitation = entry;
  pushHistory(entry);
  return entry;
}

export function getSessionState() {
  return {
    latestValidation: state.latestValidation,
    latestFixes: state.latestFixes,
    latestSampling: state.latestSampling,
    latestElicitation: state.latestElicitation,
    history: [...state.history],
  };
}

export function clearSessionState() {
  state.latestValidation = null;
  state.latestFixes = null;
  state.latestSampling = null;
  state.latestElicitation = null;
  state.history = [];
}

export function getSessionSummary() {
  return {
    latestValidation: state.latestValidation ? "present" : "none",
    latestFixes: state.latestFixes ? "present" : "none",
    latestSampling: state.latestSampling ? "present" : "none",
    latestElicitation: state.latestElicitation ? "present" : "none",
    historyCount: state.history.length,
  };
}
