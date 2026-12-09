export interface AmvRepairLoopPromptArgs {
  filePath?: string;
  ruleset?: string;
  documentType?: string;
  writeToFile?: boolean;
}

export interface AmvGenerateOrdPromptArgs {
  targetFilePath?: string;
  ruleset?: string;
  productName?: string;
  packageName?: string;
}

function boolText(value: boolean | undefined, fallback = false): string {
  return (value ?? fallback) ? "true" : "false";
}

export function buildAmvRepairLoopPrompt(args: AmvRepairLoopPromptArgs) {
  const filePath = String(args.filePath ?? "").trim() || "./examples/invalid/ORDDocument.json";
  const ruleset = String(args.ruleset ?? "").trim() || "sap:core:v1";
  const documentType = String(args.documentType ?? "").trim() || "ordDocument";
  const writeToFile = boolText(args.writeToFile, true);

  return {
    description: "Run an API Metadata Validator validation-and-fix loop until no API Metadata Validator errors remain.",
    messages: [
      {
        role: "user" as const,
        content: {
          type: "text" as const,
          text: [
            "Use the MCP server `api-metadata-validator`.",
            `Target file: ${filePath}`,
            `Ruleset: ${ruleset}`,
            `Document type: ${documentType}`,
            "",
            "Workflow:",
            `1. Call get_ruleset_metadata with ruleset=${ruleset} and documentType=${documentType}.`,
            "2. Briefly identify the most relevant error rules for modeling and structure.",
            `3. Call validate_api_metadata with filePath=${filePath}.`,
            "4. If there are fixable findings, call apply_api_metadata_validator_fixes.",
            `5. Use writeToFile=${writeToFile} when applying fixes.`,
            "6. Repeat validate_api_metadata and apply_api_metadata_validator_fixes until summary.error is 0 or no further deterministic fixes are available.",
            "7. At the end, report:",
            "   - final summary counts",
            "   - which fixes were applied",
            "   - which non-fixable findings remain, if any",
            "",
            "Important constraints:",
            "- Always prefer API Metadata Validator tool output over assumptions.",
            "- Do not claim success unless summary.error is 0.",
            "- If no deterministic API Metadata Validator fix is available, clearly state that manual changes are required.",
          ].join("\n"),
        },
      },
    ],
  };
}

export function buildAmvGenerateOrdPrompt(args: AmvGenerateOrdPromptArgs) {
  const targetFilePath = String(args.targetFilePath ?? "").trim() || "./examples/valid/generated-ord-document.json";
  const ruleset = String(args.ruleset ?? "").trim() || "sap:core:v1";
  const productName = String(args.productName ?? "").trim() || "Sample Product";
  const packageName = String(args.packageName ?? "").trim() || "sample-package";

  return {
    description: "Generate an ORD document and validate it with API Metadata Validator until no errors remain.",
    messages: [
      {
        role: "user" as const,
        content: {
          type: "text" as const,
          text: [
            "Use the MCP server `api-metadata-validator`.",
            `Target file: ${targetFilePath}`,
            `Ruleset: ${ruleset}`,
            `Product name: ${productName}`,
            `Package name: ${packageName}`,
            "",
            "Workflow:",
            "1. First call get_ruleset_metadata with ruleset=sap:core:v1 and documentType=ordDocument.",
            "2. Focus especially on ordId, namespace, package, and product modeling rules.",
            "3. Create or update the ORD document at the target file path.",
            `4. Run validate_api_metadata on ${targetFilePath}.`,
            "5. If there are deterministic API Metadata Validator suggestions, call apply_api_metadata_validator_fixes with writeToFile=true.",
            "6. Repeat until summary.error is 0.",
            "7. Return a short summary of what was generated and which API Metadata Validator issues had to be fixed.",
            "",
            "Important constraints:",
            "- Use registered SAP-compatible namespaces where required by the rules.",
            "- Do not mix incompatible resource types in one package if API Metadata Validator forbids it.",
            "- Stop only when API Metadata Validator validation reports zero errors.",
          ].join("\n"),
        },
      },
    ],
  };
}
