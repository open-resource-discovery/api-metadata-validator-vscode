import {
  createConnection,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
  InitializeParams,
  InitializeResult,
  CodeAction,
  CodeActionKind,
  TextEdit,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { URI } from "vscode-uri";

import { LOG_PREFIX, PRODUCT_NAME } from "./constants";
import { DependencyTracker } from "./dependencies/tracking";
import { buildMeta } from "./meta/documentMeta";
import { getSettings } from "./config/settings";
import {
  buildAttemptedValidatorHints,
  clearDistributionCache,
  getEffectiveDistribution,
  validatorNotFoundFinding,
} from "./validation/distribution";
import { DiagnosticsPublisher, readSuggestionFromDiagnostic } from "./validation/diagnostics";
import { shouldValidate } from "./validation/filters";
import { normalizeNamedRulesetValue } from "./validation/namedRulesets";
import { effectiveLanguageId, findWorkspaceRoot, type WorkspaceFolderLike } from "./workspace";
import { isSupportedAmvDocument } from "./documentSupport";
import { scanRefDependencies } from "./dependencies/dependencyScanner";
import { resolveRulesetPath } from "./validator/rulesetResolver";
import { resolveValidator } from "./validator/validatorResolver";
import { loadRulesetMetadata, runValidation } from "./validator/validatorRunner";

import { runAgentValidationInWorker } from "./agent/core/runAgentValidation";
import type {
  AgentValidateTextParams,
  AgentValidateTextResult,
  AgentValidationSummary,
  ValidatorFinding,
  ValidatorLlmConfig,
} from "../../shared/src/types";

type ValidateReason =
  "open" | "change" | "save" | "configChanged" | "manual" | "manualWorkspace" | "depChange" | "depSave";

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);

let workspaceFolders: WorkspaceFolderLike[] = [];
const pendingTimers = new Map<string, NodeJS.Timeout>();

const diagnosticsPublisher = new DiagnosticsPublisher(connection);
const dependencyTracker = new DependencyTracker(
  (uri) => !!documents.get(uri),
  (uri, reason) => {
    scheduleValidateUri(uri, reason);
  },
);

connection.onInitialize((params: InitializeParams): InitializeResult => {
  workspaceFolders = params.workspaceFolders ?? [];
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      codeActionProvider: true,
    },
  };
});

documents.listen(connection);

connection.onDidChangeConfiguration(() => {
  clearDistributionCache();

  for (const d of documents.all()) {
    scheduleValidateUri(d.uri, "configChanged");
  }
});

documents.onDidOpen((e) => {
  scheduleValidateUri(e.document.uri, "open");
  dependencyTracker.triggerDependentRevalidations(e.document.uri, "open");
});

documents.onDidSave((e) => {
  scheduleValidateUri(e.document.uri, "save");
  dependencyTracker.triggerDependentRevalidations(e.document.uri, "save");
});

documents.onDidChangeContent((e) => {
  scheduleValidateUri(e.document.uri, "change");
  dependencyTracker.triggerDependentRevalidations(e.document.uri, "change");
});

documents.onDidClose((e) => {
  const uri = e.document.uri;

  const t = pendingTimers.get(uri);
  if (t) {
    clearTimeout(t);
    pendingTimers.delete(uri);
  }

  const parsed = URI.parse(uri);
  const fsPath = parsed.scheme === "file" ? parsed.fsPath : undefined;

  diagnosticsPublisher.clearResults(uri);

  if (fsPath) {
    dependencyTracker.forgetRootTracking(fsPath);
  }
});

connection.onRequest("amv/validateUri", async (params: { uri: string }) => {
  await validateByUri(params.uri, "manual");
});

connection.onRequest("amv/validateUris", async (params: { uris: string[] }) => {
  const uris = Array.isArray(params.uris) ? params.uris : [];
  await validateMany(uris, "manualWorkspace");
});

// Backwards compat only.
// Despite the legacy name, this currently validates open documents only.
connection.onRequest("amv/validateWorkspace", async () => {
  const uris = documents.all().map((d) => d.uri);
  await validateMany(uris, "manualWorkspace");
});

connection.onRequest("amv/getRulesetMetadata", async (params: { uri?: string; ruleset?: string }) => {
  const requestUri =
    (typeof params?.uri === "string" && params.uri) || documents.all()[0]?.uri || workspaceFolders[0]?.uri;

  if (!requestUri) return null;

  const parsed = URI.parse(requestUri);
  const fsPath = parsed.scheme === "file" ? parsed.fsPath : undefined;
  const workspaceRoot = findWorkspaceRoot(workspaceFolders, fsPath);
  const settings = await getSettings(connection, requestUri);

  const requestedRuleset = normalizeNamedRulesetValue(
    typeof params?.ruleset === "string" && params.ruleset.trim()
      ? params.ruleset.trim()
      : resolveRulesetPath({ settings, workspaceRoot, documentFsPath: fsPath }),
  );

  if (!requestedRuleset) return null;

  return await loadRulesetMetadata({
    settings,
    workspaceRoot,
    documentFsPath: fsPath,
    ruleset: requestedRuleset,
  });
});

connection.onRequest(
  "amv/agent/validateText",
  async (params: AgentValidateTextParams): Promise<AgentValidateTextResult> => {
    const requestUri =
      (typeof params?.uri === "string" && params.uri) || documents.all()[0]?.uri || workspaceFolders[0]?.uri || null;

    const fsPath =
      (typeof params?.documentFsPath === "string" && params.documentFsPath) ||
      (requestUri && URI.parse(requestUri).scheme === "file" ? URI.parse(requestUri).fsPath : undefined);

    const text = typeof params?.documentText === "string" ? params.documentText : "";
    if (!text.trim()) {
      return agentMessageResult("No API metadata text was provided for validation.", !!params?.llmConfig);
    }

    const effectiveUri = requestUri ?? (fsPath ? URI.file(fsPath).toString() : null);
    if (!effectiveUri) {
      return agentMessageResult(
        "No document or workspace context was available to resolve the AMV package.",
        !!params?.llmConfig,
      );
    }

    const workspaceRoot = findWorkspaceRoot(workspaceFolders, fsPath);
    const settings = await getSettings(connection, effectiveUri);

    const resolvedRuleset = normalizeNamedRulesetValue(
      typeof params?.ruleset === "string" && params.ruleset.trim()
        ? params.ruleset.trim()
        : resolveRulesetPath({ settings, workspaceRoot, documentFsPath: fsPath }),
    );

    if (!isSupportedAmvDocument({ fsPath, text })) {
      return agentMessageResult(
        "The provided content is not a supported AMV document.",
        !!params?.llmConfig,
        resolvedRuleset,
      );
    }

    try {
      return await runAgentValidationInWorker({
        settings,
        workspaceRoot,
        request: {
          ...params,
          uri: effectiveUri,
          documentFsPath: fsPath,
          languageId: effectiveLanguageId(
            documents.get(effectiveUri)?.languageId ?? params?.languageId ?? "plaintext",
            fsPath,
          ),
          documentText: text,
          ruleset: resolvedRuleset,
        },
      });
    } catch (error) {
      return agentMessageResult(
        error instanceof Error ? error.message : String(error),
        !!params?.llmConfig,
        resolvedRuleset,
      );
    }
  },
);

connection.onCodeAction((params): CodeAction[] => {
  const uri = params.textDocument.uri;
  const actions: CodeAction[] = [];

  for (const d of params.context.diagnostics) {
    const suggestion = readSuggestionFromDiagnostic(d);
    if (!suggestion?.replacementText) continue;

    const editRange = suggestion.range ?? d.range;
    const title = suggestion.title ?? "Apply suggestion";

    actions.push({
      title,
      kind: CodeActionKind.QuickFix,
      edit: {
        changes: {
          [uri]: [TextEdit.replace(editRange, String(suggestion.replacementText))],
        },
      },
    });
  }

  return actions;
});

const EMPTY_AGENT_SUMMARY: AgentValidationSummary = {
  total: 0,
  error: 0,
  warn: 0,
  info: 0,
  hint: 0,
  fixable: 0,
};

function agentMessageResult(message: string, aiEnabled = false, rulesetResolved?: string): AgentValidateTextResult {
  return {
    valid: false,
    rulesetResolved,
    findings: [],
    summary: { ...EMPTY_AGENT_SUMMARY },
    aiEnabled,
    message,
  };
}

async function getClassicLlmConfig(uri: string): Promise<ValidatorLlmConfig | undefined> {
  try {
    const value = await connection.sendRequest("amv/getClassicLlmConfig", { uri });
    if (!value || typeof value !== "object") {
      return undefined;
    }

    const config = value as ValidatorLlmConfig;
    return config;
  } catch (error) {
    connection.console.error(
      `${LOG_PREFIX} classic llm config request failed: ${
        error instanceof Error ? (error.stack ?? error.message) : String(error)
      }`,
    );
    return undefined;
  }
}

function scheduleValidateUri(uri: string, reason: ValidateReason) {
  const old = pendingTimers.get(uri);
  if (old) clearTimeout(old);

  pendingTimers.set(
    uri,
    setTimeout(() => {
      pendingTimers.delete(uri);
      validateByUri(uri, reason).catch((err) => {
        connection.console.error(`${LOG_PREFIX} validate failed: ${err}`);
      });
    }, 350),
  );
}

async function validateMany(uris: string[], reason: ValidateReason) {
  const openSet = new Set(documents.all().map((d) => d.uri));
  uris = uris.filter((u) => openSet.has(u));
  if (uris.length === 0) return;

  const limit = 4;
  let idx = 0;

  const worker = async () => {
    while (idx < uris.length) {
      const cur = uris[idx++];
      await validateByUri(cur, reason);
    }
  };

  await Promise.all(new Array(Math.min(limit, uris.length)).fill(0).map(() => worker()));
}

async function validateByUri(uri: string, reason: ValidateReason) {
  const openDoc = documents.get(uri);
  if (openDoc) {
    const parsed = URI.parse(uri);
    const fsPath = parsed.scheme === "file" ? parsed.fsPath : undefined;

    await validateCore({
      uri,
      fsPath,
      languageId: effectiveLanguageId(openDoc.languageId, fsPath),
      text: openDoc.getText(),
      version: openDoc.version,
      isOpenDoc: true,
      reason,
    });
    return;
  }

  return;
}

async function validateCore(params: {
  uri: string;
  fsPath: string | undefined;
  languageId: string;
  text: string;
  version: number | undefined;
  isOpenDoc: boolean;
  reason: ValidateReason;
}) {
  const { uri, fsPath, languageId, text, version, isOpenDoc, reason } = params;

  const workspaceRoot = findWorkspaceRoot(workspaceFolders, fsPath);
  const settings = await getSettings(connection, uri);

  const classicLlmConfig = await getClassicLlmConfig(uri);

  if (classicLlmConfig) {
    settings.validator = {
      ...settings.validator,
      ai: classicLlmConfig,
    };
  }

  const isManual = reason === "manual" || reason === "manualWorkspace";
  const run = settings.run;

  if (!isManual) {
    if (run === "manual") return;
    if ((reason === "change" || reason === "depChange") && run !== "onType") return;
    if ((reason === "save" || reason === "depSave") && run !== "onSave") return;
  }

  if (!shouldValidate(settings, languageId, fsPath, workspaceRoot)) {
    diagnosticsPublisher.clearResults(uri);
    if (fsPath) dependencyTracker.clearRootDeps(fsPath);
    return;
  }

  if (!isSupportedAmvDocument({ fsPath, text })) {
    diagnosticsPublisher.clearResults(uri);
    if (fsPath) dependencyTracker.clearRootDeps(fsPath);
    return;
  }

  const distribution = await getEffectiveDistribution(settings, workspaceRoot);

  const resolvedRuleset = normalizeNamedRulesetValue(
    resolveRulesetPath({ settings, workspaceRoot, documentFsPath: fsPath }),
  );

  const resolved = await resolveValidator({
    workspaceRoot,
    preferWorkspace: settings.validator.preferWorkspace,
    overrideCommand: settings.validator.command,
    candidates: settings.validator.candidates,
  });

  if (!resolved) {
    if (fsPath) dependencyTracker.clearRootDeps(fsPath);

    const findings = [
      validatorNotFoundFinding({
        uri,
        distribution,
        settings,
        workspaceRoot,
        attempted: buildAttemptedValidatorHints(settings, workspaceRoot),
      }),
    ];

    const meta = buildMeta({
      fsPath,
      languageId,
      text,
      settings,
      resolvedRuleset,
      validator: null,
      findings,
    });

    diagnosticsPublisher.publishResults(uri, fsPath, findings, meta);
    return;
  }

  const forceMode = isOpenDoc ? undefined : "file";

  let findings: ValidatorFinding[] = [];
  try {
    findings = await runValidation({
      settings,
      validator: resolved,
      workspaceRoot,
      documentUri: uri,
      documentFsPath: fsPath,
      documentText: text,
      resolvedRuleset,
      forceMode,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    findings = [
      {
        code: "amv-validator-exec-failed",
        severity: "error",
        source: uri,
        range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
        message: `${PRODUCT_NAME} execution failed: ${msg}`,
      },
    ];
  }

  if (isOpenDoc && version !== undefined) {
    const latest = documents.get(uri);
    if (!latest || latest.version !== version) return;
  }

  if (fsPath) {
    if (settings.dependencies?.enable) {
      const deps = scanRefDependencies(text, fsPath).deps;
      dependencyTracker.updateRootDeps(fsPath, deps);
    } else {
      dependencyTracker.clearRootDeps(fsPath);
    }
  }

  const meta = buildMeta({
    fsPath,
    languageId,
    text,
    settings,
    resolvedRuleset,
    validator: resolved,
    findings,
  });

  diagnosticsPublisher.publishResults(uri, fsPath, findings, meta);
}

connection.listen();
