import * as vscode from "vscode";

import { FilterState } from "../state/filterState";
import { isSupportedAmvDocument } from "../documentSupport";
import { IssuesStore, UiIssue } from "../state/issuesStore";
import { countRulesBySeverity, filterRulesBeforeSeverity, filterRulesForDisplay } from "./rules";
import { renderPlaygroundHtml } from "./webviewHtml";
import {
  countIssues,
  LoadRulesetMetadata,
  PlaygroundRulesState,
  PlaygroundViewState,
  getPolicyOptions,
  RuleSeverityKey,
  VisibleSeverity,
} from "./types";
import { AgentSettingsStore, AgentSettingsSavePayload } from "../agent/config/config";

export type {
  VisibleSeverity,
  SeverityCounts,
  PlaygroundRulesState,
  RuleSeverityKey,
  LoadRulesetMetadata,
  PlaygroundViewState,
} from "./types";

type PlaygroundIncomingMessage = {
  type?: string;
  severity?: string;
  value?: boolean | string | AgentSettingsSavePayload;
  query?: string;
  id?: string;
  policy?: string;
  url?: string;
};

const VISIBLE_SEVERITIES = new Set<VisibleSeverity>(["error", "warn", "info"]);

export class AmvPlaygroundViewProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private ready = false;

  private lastState: PlaygroundViewState | null = null;
  private readonly rulesCache = new Map<string, PlaygroundRulesState>();
  private loadingRulesKey: string | null = null;

  private ruleQuery = "";
  private readonly enabledRuleSeverities = new Set<RuleSeverityKey>(["error", "warning", "info"]);
  private currentPage: "details" | "agentSettings" = "details";

  private agentSettingsSnapshot: Awaited<ReturnType<AgentSettingsStore["read"]>> | null = null;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly store: IssuesStore,
    private readonly filter: FilterState,
    private readonly loadRulesetMetadata: LoadRulesetMetadata,
    private readonly agentSettingsStore: AgentSettingsStore,
  ) {}

  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    this.ready = false;

    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    view.onDidDispose(() => {
      if (this.view === view) {
        this.view = undefined;
        this.ready = false;
      }
    });

    view.webview.onDidReceiveMessage((msg) => void this.handleMessage(msg));
    view.webview.html = renderPlaygroundHtml(view.webview);

    void this.refresh();
  }

  private async ensureAgentSettingsLoaded() {
    this.agentSettingsSnapshot ??= await this.agentSettingsStore.read();
  }

  private async reloadAgentSettings(message?: string) {
    this.agentSettingsSnapshot = await this.agentSettingsStore.read();
    this.lastState = this.computeState(message);
    this.postState();
  }

  async refresh(message?: string) {
    await this.ensureAgentSettingsLoaded();
    this.lastState = this.computeState(message);

    if (!this.view) return;

    this.postState();

    if (this.lastState.selectedPolicy) {
      void this.ensureRulesForSelection(this.lastState.selectedPolicy);
    }
  }

  private postState() {
    if (!this.view || !this.ready || !this.lastState) return;
    void this.view.webview.postMessage({
      type: "state",
      state: this.lastState,
    });
  }

  private getRulesRequestUri(): string | null {
    const activeDoc = vscode.window.activeTextEditor?.document;
    if (activeDoc?.uri.scheme === "file") return activeDoc.uri.toString();
    return vscode.workspace.workspaceFolders?.[0]?.uri.toString() ?? null;
  }

  private getRulesCacheKey(ruleset: string): string | null {
    const requestUri = this.getRulesRequestUri();
    if (!requestUri || !ruleset) return null;
    const cfg = vscode.workspace.getConfiguration("amv", vscode.Uri.parse(requestUri));
    return JSON.stringify([
      requestUri,
      ruleset,
      cfg.get("validator.internalPackage"),
      cfg.get("validator.publicPackage"),
    ]);
  }

  private getCachedRules(key: string | null): PlaygroundRulesState {
    if (!key) {
      return {
        isLoading: false,
        error: null,
        items: [],
      };
    }

    const cached = this.rulesCache.get(key);
    if (cached) return cached;

    return {
      isLoading: this.loadingRulesKey === key,
      error: null,
      items: [],
    };
  }

  private async ensureRulesForSelection(selectedPolicy: string) {
    const requestUri = this.getRulesRequestUri();
    const key = this.getRulesCacheKey(selectedPolicy);

    if (!key || this.rulesCache.has(key) || this.loadingRulesKey === key) return;

    this.loadingRulesKey = key;
    this.lastState = this.computeState();
    this.postState();

    try {
      const payload = await this.loadRulesetMetadata({
        uri: requestUri,
        ruleset: selectedPolicy,
      });

      if (payload) {
        this.rulesCache.set(key, {
          isLoading: false,
          error: null,
          items: payload.rules ?? [],
          availableRulesets: payload.availableRulesets,
        });
      } else {
        this.rulesCache.set(key, {
          isLoading: false,
          error: "Rules metadata is not available for this ruleset.",
          items: [],
        });
      }
    } catch (err) {
      this.rulesCache.set(key, {
        isLoading: false,
        error: err instanceof Error ? err.message : "Failed to load rules metadata.",
        items: [],
      });
    } finally {
      if (this.loadingRulesKey === key) this.loadingRulesKey = null;
      void this.refresh();
    }
  }

  private computeState(message?: string): PlaygroundViewState {
    const activeDoc = vscode.window.activeTextEditor?.document ?? null;
    const hasActiveFile = !!activeDoc && activeDoc.uri.scheme === "file";
    const activeLabel = activeDoc && hasActiveFile ? vscode.workspace.asRelativePath(activeDoc.uri, false) : null;

    const isSupported =
      !!activeDoc &&
      hasActiveFile &&
      isSupportedAmvDocument({
        fsPath: activeDoc.uri.fsPath,
        text: activeDoc.getText(),
      });

    const activeUri = activeDoc && isSupported ? activeDoc.uri.toString() : null;

    const unfilteredIssues = activeUri
      ? this.store.getIssuesForRoot(activeUri).filter((i) => i.severity !== "hint")
      : [];

    const filteredIssues = this.filter.apply(unfilteredIssues).filter((i) => i.severity !== "hint");
    const unfilteredCounts = countIssues(unfilteredIssues);

    const meta = activeUri ? (this.store.getMeta(activeUri) ?? null) : null;
    const configuredPolicy = vscode.workspace.getConfiguration("amv", activeDoc?.uri).get<string>("rulesetFile") || "";
    const selectedPolicy = configuredPolicy || meta?.policyLevel || "sap:core:v1";

    const hasResult = !!activeUri && !!meta;
    const isValid = hasResult && unfilteredCounts.total === 0;

    const rulesKey = this.getRulesCacheKey(selectedPolicy);
    const rawRulesState = this.getCachedRules(rulesKey);

    const activeDocumentType = meta?.documentType && meta.documentType !== "unknown" ? meta.documentType : null;
    const rulesBeforeSeverity = filterRulesBeforeSeverity(rawRulesState.items, activeDocumentType, this.ruleQuery);

    const rulesState = {
      ...rawRulesState,
      items: filterRulesForDisplay(rawRulesState.items, activeDocumentType, this.ruleQuery, this.enabledRuleSeverities),
      counts: countRulesBySeverity(rulesBeforeSeverity),
      enabledSeverities: Array.from(this.enabledRuleSeverities),
      query: this.ruleQuery,
    };

    return {
      activeUri,
      activeLabel,
      meta,
      policyOptions: getPolicyOptions(selectedPolicy, rawRulesState.availableRulesets),
      selectedPolicy,
      issues: filteredIssues,
      counts: countIssues(filteredIssues),
      validation: {
        hasActiveFile,
        isSupported,
        hasResult,
        isValid,
        unfilteredTotal: unfilteredCounts.total,
        unfilteredFixable: unfilteredCounts.fixable,
      },
      rules: rulesState,
      filter: {
        severities: {
          error: this.filter.severities.error,
          warn: this.filter.severities.warn,
          info: this.filter.severities.info,
        },
        fixableOnly: this.filter.fixableOnly,
        query: this.filter.query,
      },
      page: this.currentPage,
      agentSettings: this.agentSettingsSnapshot,
      uiMessage: message ?? null,
    };
  }

  public showAgentSettings(): void {
    this.currentPage = "agentSettings";
    this.view?.show?.(true);
    void this.refresh();
  }

  public showDetails(): void {
    this.currentPage = "details";
    this.view?.show?.(true);
    void this.refresh();
  }

  private findIssueById(id: string): UiIssue | undefined {
    return this.store.getAllIssues().find((i) => i.id === id);
  }

  private asStringValue(value: PlaygroundIncomingMessage["value"]): string | null {
    return typeof value === "string" ? value : null;
  }

  private async handleUiNavigationMessage(type: string): Promise<boolean> {
    if (type === "ready") {
      this.ready = true;
      this.postState();
      return true;
    }

    if (type === "openAgentSettings") {
      this.showAgentSettings();
      return true;
    }

    if (type === "openDetails") {
      this.showDetails();
      return true;
    }

    return false;
  }

  private async handleAgentSettingsMessage(msg: PlaygroundIncomingMessage): Promise<boolean> {
    if (msg.type === "saveAgentSettings") {
      if (!msg.value || typeof msg.value !== "object") {
        return true;
      }

      const payload = msg.value;
      await this.agentSettingsStore.save(payload);
      await this.reloadAgentSettings("Settings saved.");
      await vscode.commands.executeCommand("amv.revalidateActiveOrOpen");
      return true;
    }

    if (msg.type === "clearAgentSecret") {
      const secret = this.asStringValue(msg.value);
      if (secret === "openAiApiKey" || secret === "aiCoreServiceKey") {
        await this.agentSettingsStore.clearSecret(secret);
        await this.reloadAgentSettings("Stored secret removed.");
        await vscode.commands.executeCommand("amv.revalidateActiveOrOpen");
      }
      return true;
    }

    return false;
  }

  private async handleFilterMessage(msg: PlaygroundIncomingMessage): Promise<boolean> {
    if (msg.type === "toggleSeverity") {
      const severity = String(msg.severity ?? "").toLowerCase() as VisibleSeverity;
      if (!VISIBLE_SEVERITIES.has(severity)) return true;

      const next: Record<VisibleSeverity, boolean> = {
        error: this.filter.severities.error,
        warn: this.filter.severities.warn,
        info: this.filter.severities.info,
        [severity]: !this.filter.severities[severity],
      };

      this.filter.setSeverities(next);
      await this.refresh();
      return true;
    }

    if (msg.type === "setFixableOnly") {
      this.filter.setFixableOnly(!!msg.value);
      await this.refresh();
      return true;
    }

    if (msg.type === "setQuery") {
      this.filter.setQuery(String(msg.query ?? ""));
      await this.refresh();
      return true;
    }

    if (msg.type === "clearFilter") {
      this.filter.reset();
      await this.refresh();
      return true;
    }

    return false;
  }

  private async handleIssueMessage(msg: PlaygroundIncomingMessage): Promise<boolean> {
    if (msg.type === "applyAllFixesSelected") {
      const root = this.lastState?.activeUri ?? null;
      if (!root) return true;

      await vscode.commands.executeCommand("amv.file.applyAllFixes", root);
      return true;
    }

    if (msg.type === "openIssue" || msg.type === "applyFix" || msg.type === "openDocs" || msg.type === "copyMessage") {
      const id = String(msg.id ?? "");
      const issue = this.findIssueById(id);
      if (!issue) return true;

      if (msg.type === "openIssue") {
        await vscode.commands.executeCommand("amv.issue.open", issue);
      } else if (msg.type === "applyFix") {
        await vscode.commands.executeCommand("amv.issue.applyFix", issue);
      } else if (msg.type === "openDocs") {
        await vscode.commands.executeCommand("amv.issue.openDocs", issue);
      } else if (msg.type === "copyMessage") {
        await vscode.commands.executeCommand("amv.issue.copyMessage", issue);
      }

      return true;
    }

    return false;
  }

  private async handleRuleMessage(msg: PlaygroundIncomingMessage): Promise<boolean> {
    if (msg.type === "setRuleQuery") {
      this.ruleQuery = this.asStringValue(msg.value) ?? "";
      await this.refresh();
      return true;
    }

    if (msg.type === "toggleRuleSeverity") {
      const severity = String(msg.severity ?? "") as RuleSeverityKey;
      if (severity !== "error" && severity !== "warning" && severity !== "info") return true;

      if (this.enabledRuleSeverities.has(severity)) {
        this.enabledRuleSeverities.delete(severity);
      } else {
        this.enabledRuleSeverities.add(severity);
      }

      await this.refresh();
      return true;
    }

    if (msg.type === "openRuleDocs") {
      const url = String(msg.url ?? "").trim();
      if (!url) return true;

      await vscode.env.openExternal(vscode.Uri.parse(url));
      return true;
    }

    return false;
  }

  private async handlePolicyMessage(msg: PlaygroundIncomingMessage): Promise<boolean> {
    if (msg.type !== "setPolicy") {
      return false;
    }

    const value = typeof msg.policy === "string" && msg.policy.trim() ? msg.policy.trim() : null;
    if (!value) return true;

    const cfg = vscode.workspace.getConfiguration("amv");
    await cfg.update("rulesetFile", value, vscode.ConfigurationTarget.Workspace);

    await this.refresh();
    await vscode.commands.executeCommand("amv.revalidateActiveOrOpen");
    return true;
  }

  private async handleMessage(msg: PlaygroundIncomingMessage) {
    if (await this.handleUiNavigationMessage(msg.type ?? "")) return;
    if (await this.handleAgentSettingsMessage(msg)) return;
    if (await this.handleFilterMessage(msg)) return;
    if (await this.handleIssueMessage(msg)) return;
    if (await this.handleRuleMessage(msg)) return;
    if (await this.handlePolicyMessage(msg)) return;
  }
}
