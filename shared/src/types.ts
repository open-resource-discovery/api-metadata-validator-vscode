export type RunMode = "onType" | "onSave" | "manual";
export type ValidatorMode = "file" | "tempFile";
export type FindingSeverity = "error" | "warn" | "info" | "hint";
export type ValidatorDistribution = "auto" | "internal" | "public";
export type RuleSeverityKey = "error" | "warning" | "info";

export type AmvFileType = "yaml" | "json" | "jsonc" | "graphql" | "xml" | "unknown";

export type AmvDocumentType =
  | "openapi2"
  | "openapi3"
  | "asyncapi"
  | "ordDocument"
  | "ordConfig"
  | "graphql"
  | "edmx"
  | "csnInterop"
  | "a2aAgentCard"
  | "mcpServerCard"
  | "unknown";

export interface DocumentMeta {
  fileType: AmvFileType;

  documentType: AmvDocumentType;
  documentTypeLabel: string;

  policyLevel: string | null;

  autoRun: boolean;
  run: RunMode;

  validator?: {
    kind: ResolvedValidator["kind"];
    distribution: ValidatorDistribution;
  };
}

export interface ValidatorFinding {
  code: string;
  message: string;
  severity: FindingSeverity;
  source: string;
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  };
  path?: Array<string | number>;
  suggestion?: {
    title?: string;
    replacementText: string;
    range?: ValidatorFinding["range"];
  };
  documentationUrl?: string;
}

export interface RulesetRuleItem {
  code: string;
  severity: FindingSeverity;
  weight: number;
  description: string | null;
  remedy: string | null;
  documentationUrl?: string;
  formats?: string[];
}

export interface RulesetMetadataPayload {
  ruleset: string;
  availableRulesets?: string[];
  rulesetUrl?: string;
  rules: RulesetRuleItem[];
}

export interface ValidatorLlmConfig {
  provider: "openai-compatible" | "sap-ai-core";
  model: string;
  aiCoreServiceKey?: string;
  aiCoreResourceGroup?: string;
  aiCoreApiVersion?: string;
  openAiApiKey?: string;
  openAiBaseUrl?: string;
  temperature?: number;
  rateLimit?: {
    requestsPerMinute?: number;
    autoRetry?: boolean;
  };
}

export interface AmvSettings {
  enable: boolean;
  run: RunMode;
  validateLanguages: string[];
  distribution?: ValidatorDistribution;
  validateFiles: string[];
  rulesetFile: string | null;
  ruleset: {
    autoDiscover: boolean;
    candidates: string[];
  };

  dependencies: {
    enable: boolean;
  };
  maxProblems: number;
  internalRegistry?: string;
  internalPackage?: string;
  publicPackage?: string;

  validator: {
    preferWorkspace: boolean;
    command: string | null;
    candidates: string[];
    args: string[];
    mode: ValidatorMode;
    distribution: ValidatorDistribution;
    internalRegistry?: string;
    internalPackage?: string;
    publicPackage?: string;
    failSeverity?: "error" | "warning" | "info";
    /** Named profiles with host-controlled selection that require the package API. */
    packageApiOnlyProfiles?: string[];
    ignoreOverrides?: boolean;
    quiet?: boolean;
    ai?: ValidatorLlmConfig;
  };
}

export interface ResolvedValidator {
  kind: "workspace" | "global" | "override";
  commandPath: string;
}

export interface PublishFindingsPayload {
  rootUri: string;
  findings: ValidatorFinding[];
  meta?: DocumentMeta | null;
}

export type AgentLlmProvider = "openai-compatible" | "sap-ai-core";

export interface AgentLlmConfig {
  provider: AgentLlmProvider;
  model: string;
  aiCoreServiceKey?: string;
  aiCoreResourceGroup?: string;
  aiCoreApiVersion?: string;
  openAiApiKey?: string;
  openAiBaseUrl?: string;
  temperature?: number;
  rateLimit?: {
    requestsPerMinute?: number;
    autoRetry?: boolean;
  };
}

export interface AgentValidateTextParams {
  uri?: string | null;
  documentFsPath?: string;
  documentText: string;
  languageId?: string;
  ruleset?: string;
  llmConfig?: AgentLlmConfig;
  maxProblems?: number;
}

export interface AgentValidationSummary {
  total: number;
  error: number;
  warn: number;
  info: number;
  hint: number;
  fixable: number;
}

export interface AgentValidateTextResult {
  valid: boolean;
  rulesetResolved?: string;
  findings: ValidatorFinding[];
  summary: AgentValidationSummary;
  aiEnabled: boolean;
  message?: string;
}
