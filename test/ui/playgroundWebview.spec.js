const { test, expect } = require("@playwright/test");

const { mountPlaygroundWebview } = require("./helpers/playgroundHarness");
const {
  agentSettings,
  baseState,
  supportedDocumentState,
  unsupportedDocumentState,
  validDocumentState,
} = require("./helpers/playgroundStates");

test.describe("AMV playground webview", () => {
  test("renders empty, unsupported, and valid states", async ({ page }) => {
    const webview = await mountPlaygroundWebview(page);
    await webview.clearMessages();

    await webview.postState(baseState());

    await expect(page.getByText("No active file.")).toBeVisible();
    await expect(page.getByText("Open a supported API Metadata Validator document to inspect details.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply all fixes" })).toBeDisabled();

    await webview.postState(unsupportedDocumentState());

    await expect(
      page.getByText("The active file is unsupported or not relevant for API Metadata Validator."),
    ).toBeVisible();
    await expect(page.getByText("Unsupported or irrelevant file for API Metadata Validator.")).toBeVisible();

    await webview.postState(validDocumentState());

    await expect(page.getByText("Document is valid")).toBeVisible();
    await expect(page.getByText("No findings for the active supported document.")).toBeVisible();
  });

  test("refreshes the policy picker when the active host returns an additional profile", async ({ page }) => {
    const webview = await mountPlaygroundWebview(page);
    const initial = supportedDocumentState();
    await webview.postState(initial);
    await expect(page.locator("#policy")).toHaveValue(initial.selectedPolicy);

    const external = "example:agents:v1";
    await webview.postState({
      ...initial,
      selectedPolicy: external,
      policyOptions: [...initial.policyOptions, { id: external, label: external }],
    });
    await expect(page.locator("#policy")).toHaveValue(external);
    await expect(page.locator("#policy option", { hasText: external })).toHaveCount(1);

    await page.locator("#policy").selectOption(initial.selectedPolicy);
    await expect.poll(() => webview.lastMessageOfType("setPolicy")).toMatchObject({ policy: initial.selectedPolicy });
    await webview.postState(initial);
    await expect(page.locator("#policy option", { hasText: external })).toHaveCount(0);
  });

  test("renders findings and emits result actions", async ({ page }) => {
    const webview = await mountPlaygroundWebview(page);
    await webview.clearMessages();

    await webview.postState(supportedDocumentState());

    const results = page.locator("#results");

    await expect(page.getByText("openapi.yaml")).toBeVisible();
    await expect(page.getByText("OpenAPI 3.x • yaml")).toBeVisible();

    await expect(results.getByRole("button", { name: "sap-oas-operation-summary" })).toBeVisible();
    await expect(
      results.locator(".issueMessage").filter({ hasText: /^Operation summary is missing\.$/ }),
    ).toBeVisible();
    await expect(
      results.locator(".issueTitleLink, .issueTitleText").filter({
        hasText: /^sap-oas-operation-description$/,
      }),
    ).toBeVisible();

    await expect(page.getByRole("button", { name: "Apply all fixes" })).toBeEnabled();

    await results.getByRole("button", { name: "Accept suggestion" }).click();
    await expect
      .poll(() => webview.lastMessageOfType("applyFix"))
      .toEqual({
        type: "applyFix",
        id: "issue-1",
      });

    await page.getByRole("button", { name: "Apply all fixes" }).click();
    await expect
      .poll(() => webview.lastMessageOfType("applyAllFixesSelected"))
      .toEqual({
        type: "applyAllFixesSelected",
      });

    await page.getByRole("button", { name: /^Error\b/ }).click();
    await expect
      .poll(() => webview.lastMessageOfType("toggleSeverity"))
      .toEqual({
        type: "toggleSeverity",
        severity: "error",
      });

    await webview.clearMessages();

    const findingsSearch = page.locator("#search");
    await expect(findingsSearch).toBeVisible();

    await findingsSearch.fill("summary");
    await findingsSearch.dispatchEvent("input");

    await expect
      .poll(() => webview.lastMessageOfType("setQuery"))
      .toEqual({
        type: "setQuery",
        query: "summary",
      });

    await page.getByLabel("Fixable only").check();
    await expect
      .poll(() => webview.lastMessageOfType("setFixableOnly"))
      .toEqual({
        type: "setFixableOnly",
        value: true,
      });

    await page.getByRole("button", { name: "Reset view" }).click();
    await expect
      .poll(() => webview.lastMessageOfType("clearFilter"))
      .toEqual({
        type: "clearFilter",
      });
  });

  test("renders rules and emits rules actions", async ({ page }) => {
    const webview = await mountPlaygroundWebview(page);
    await webview.clearMessages();

    await webview.postState(supportedDocumentState());

    await page.getByRole("tab", { name: "Rules" }).click();

    const rulesList = page.locator("#rulesList");

    await expect(page.getByRole("tab", { name: "Rules" })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#rulesetLabel")).toHaveText("SAP Core v1 (Stable, recommended)");
    await expect(page.locator("#rulesetMeta")).toHaveText("Filtered by document type: OpenAPI 3.x • 2 shown");

    await expect(rulesList.getByRole("button", { name: "sap-oas-operation-summary" })).toBeVisible();
    await expect(rulesList.getByText("Operations should provide a clear summary.")).toBeVisible();

    await rulesList.getByRole("button", { name: "sap-oas-operation-summary" }).click();
    await expect
      .poll(() => webview.lastMessageOfType("openRuleDocs"))
      .toEqual({
        type: "openRuleDocs",
        url: "https://example.test/rules/sap-oas-operation-summary",
      });

    await page.locator("#rulesBadges .countBadge.error").click();
    await expect
      .poll(() => webview.lastMessageOfType("toggleRuleSeverity"))
      .toEqual({
        type: "toggleRuleSeverity",
        severity: "error",
      });

    await page.getByPlaceholder("Search rules...").fill("description");
    await expect
      .poll(() => webview.lastMessageOfType("setRuleQuery"))
      .toEqual({
        type: "setRuleQuery",
        value: "description",
      });
  });

  test("renders rules loading, error, and empty states", async ({ page }) => {
    const webview = await mountPlaygroundWebview(page);

    await webview.postState(
      supportedDocumentState({
        rules: {
          isLoading: true,
          error: null,
          items: [],
          counts: {
            error: 0,
            warning: 0,
            info: 0,
          },
          enabledSeverities: ["error", "warning", "info"],
          query: "",
        },
      }),
    );

    await page.getByRole("tab", { name: "Rules" }).click();

    const rulesList = page.locator("#rulesList");

    await expect(rulesList.getByText("Loading rules for the selected ruleset...")).toBeVisible();
    await expect(page.locator("#rulesetMeta")).toHaveText("Loading rules...");

    await webview.postState(
      supportedDocumentState({
        rules: {
          isLoading: false,
          error: "Rules metadata is not available for this ruleset.",
          items: [],
          counts: {
            error: 0,
            warning: 0,
            info: 0,
          },
          enabledSeverities: ["error", "warning", "info"],
          query: "",
        },
      }),
    );

    await expect(page.locator("#rulesetMeta")).toHaveText("Rules metadata is not available for this ruleset.");
    await expect(rulesList.getByText("Rules metadata is not available for this ruleset.")).toBeVisible();

    await webview.postState(
      supportedDocumentState({
        rules: {
          isLoading: false,
          error: null,
          items: [],
          counts: {
            error: 0,
            warning: 0,
            info: 0,
          },
          enabledSeverities: ["error", "warning", "info"],
          query: "",
        },
      }),
    );

    await expect(rulesList.getByText("No rules found for the current configuration.")).toBeVisible();
  });

  test("renders agent settings and emits settings actions", async ({ page }) => {
    const webview = await mountPlaygroundWebview(page);
    await webview.clearMessages();

    await webview.postState(
      baseState({
        page: "agentSettings",
        agentSettings: agentSettings(),
        uiMessage: "Settings saved.",
      }),
    );

    await expect(page.getByRole("heading", { name: "API Metadata Validator Settings" })).toBeVisible();
    await expect(page.getByText("Settings saved.")).toBeVisible();
    await expect(page.getByText("API key stored")).toBeVisible();

    await page.getByLabel("Model / deployment").fill("gpt-demo");
    await page.getByLabel("API key").fill("secret-demo-key");
    await page.getByRole("button", { name: "Save settings" }).click();

    const saveMessage = await webview.lastMessageOfType("saveAgentSettings");

    expect(saveMessage).toMatchObject({
      type: "saveAgentSettings",
      value: {
        provider: "openai-compatible",
        model: "gpt-demo",
        openAiApiKey: "secret-demo-key",
        enableInTools: true,
        showActivityBarEntry: true,
        showSecondarySidebarEntry: true,
        showStatusBarEntry: true,
      },
    });

    await page.getByRole("button", { name: "Clear stored API key" }).click();
    await expect
      .poll(() => webview.lastMessageOfType("clearAgentSecret"))
      .toEqual({
        type: "clearAgentSecret",
        value: "openAiApiKey",
      });

    await page.getByRole("button", { name: "Back to details" }).click();
    await expect
      .poll(() => webview.lastMessageOfType("openDetails"))
      .toEqual({
        type: "openDetails",
      });
  });

  test("toggles provider-specific settings sections", async ({ page }) => {
    const webview = await mountPlaygroundWebview(page);

    await webview.postState(
      baseState({
        page: "agentSettings",
        agentSettings: agentSettings({
          provider: "none",
          hasOpenAiApiKey: false,
        }),
      }),
    );

    await expect(page.locator("#openAiSection")).toBeHidden();
    await expect(page.locator("#sapAiSection")).toBeHidden();

    await page.getByLabel("API provider").selectOption("openai-compatible");
    await expect(page.locator("#openAiSection")).toBeVisible();
    await expect(page.locator("#sapAiSection")).toBeHidden();

    await page.getByLabel("API provider").selectOption("sap-ai-core");
    await expect(page.locator("#openAiSection")).toBeHidden();
    await expect(page.locator("#sapAiSection")).toBeVisible();
  });
});
