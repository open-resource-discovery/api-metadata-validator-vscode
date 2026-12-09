import * as vscode from "vscode";

import { AgentSettingsState } from "../config/config";

function esc(value: unknown): string {
  let text = "";

  if (typeof value === "string") {
    text = value;
  } else if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    text = String(value);
  }

  return text.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");
}

export function renderAgentSettingsPage(state: AgentSettingsState): string {
  const showOpenAiSection = state.provider === "openai-compatible";
  const showSapAiSection = state.provider === "sap-ai-core";

  return `
    <section class="settingsShell" aria-label="API Metadata Validator settings">
      <section class="settingsHero panel">
        <div class="settingsHeader">
          <div class="settingsIntro">
            <div class="settingsEyebrow">API Metadata Validator</div>
            <h1 class="title">API Metadata Validator Settings</h1>
            <p class="subtitle">
              Configure optional AI validation, agent integrations, and where API Metadata Validator appears in VS Code.
            </p>
          </div>
          <button class="secondaryAction" id="backToDetails" type="button">Back to details</button>
        </div>

        <div class="settingsMetaList" aria-label="Storage information">
          <span class="settingsBadge">Settings stored in VS Code</span>
          <span class="settingsBadge">Secrets stored in SecretStorage</span>
          <span class="settingsBadge">AI is optional</span>
        </div>
      </section>

      <section class="panel settingsSection">
        <div class="sectionHeader">
          <div>
            <div class="sectionTitle">AI provider</div>
            <p class="sectionDescription">
              Select a provider only if you want API Metadata Validator AI-powered rules to run.
            </p>
          </div>
        </div>

        <div class="settingsGrid">
          <label class="field">
            <span class="label">API provider</span>
            <select id="provider">
              <option value="none"${state.provider === "none" ? " selected" : ""}>None</option>
              <option value="openai-compatible"${state.provider === "openai-compatible" ? " selected" : ""}>OpenAI-compatible</option>
              <option value="sap-ai-core"${state.provider === "sap-ai-core" ? " selected" : ""}>SAP AI Core</option>
            </select>
            <span class="fieldHint">Without a provider, validation stays deterministic.</span>
          </label>

          <label class="field">
            <span class="label">Model / deployment</span>
            <input id="model" type="text" value="${esc(state.model)}" placeholder="gpt-4.1-mini or SAP deployment id" />
            <span class="fieldHint">Required only when an AI provider is selected.</span>
          </label>

          <label class="field">
            <span class="label">Temperature</span>
            <input id="temperature" type="number" min="0" max="2" step="0.1" value="${esc(state.temperature)}" />
            <span class="fieldHint">Use 0 for stable validation behavior.</span>
          </label>

          <label class="field">
            <span class="label">Rate limit</span>
            <input id="rpm" type="number" min="1" step="1" value="${esc(state.rateLimitRequestsPerMinute)}" />
            <span class="fieldHint">Maximum AI requests per minute.</span>
          </label>
        </div>
      </section>

      <section class="panel settingsSection">
        <div class="sectionHeader">
          <div>
            <div class="sectionTitle">Behavior</div>
            <p class="sectionDescription">
              Control where optional AI-powered rules are allowed to run.
            </p>
          </div>
        </div>

        <div class="toggleGrid">
          <label class="toggleCard">
            <span class="toggleControl">
              <input id="enabled" type="checkbox"${state.enabled ? " checked" : ""} />
            </span>
            <span class="toggleText">
              <span class="toggleTitle">Enable agent integrations</span>
              <span class="toggleDesc">Master switch for optional AI-related agent configuration.</span>
            </span>
          </label>

          <label class="toggleCard">
            <span class="toggleControl">
              <input id="enableInTools" type="checkbox"${state.enableInTools ? " checked" : ""} />
            </span>
            <span class="toggleText">
              <span class="toggleTitle">Enable AI rules for tools / MCP</span>
              <span class="toggleDesc">Allow native tools and MCP flows to include AI-powered validator rules.</span>
            </span>
          </label>

          <label class="toggleCard">
            <span class="toggleControl">
              <input id="enableInEditor" type="checkbox"${state.enableInEditor ? " checked" : ""} />
            </span>
            <span class="toggleText">
              <span class="toggleTitle">Enable AI rules in editor validation</span>
              <span class="toggleDesc">Allow classic editor validation to include AI-powered validator rules.</span>
            </span>
          </label>

          <label class="toggleCard">
            <span class="toggleControl">
              <input id="exposeMcpToVsCode" type="checkbox"${state.exposeMcpToVsCode ? " checked" : ""} />
            </span>
            <span class="toggleText">
              <span class="toggleTitle">Expose MCP server inside VS Code</span>
              <span class="toggleDesc">Optional. Keep disabled unless you explicitly want MCP surfaced inside VS Code.</span>
            </span>
          </label>
        </div>
      </section>

      <section class="panel settingsSection providerSection" id="openAiSection"${showOpenAiSection ? "" : " hidden"}>
        <div class="sectionHeader">
          <div>
            <div class="sectionTitle">OpenAI-compatible credentials</div>
            <p class="sectionDescription">
              Configure an OpenAI-compatible endpoint. The API key is stored securely.
            </p>
          </div>
          <span class="secretState${state.hasOpenAiApiKey ? " ok" : ""}" id="openAiSecretState">
            ${state.hasOpenAiApiKey ? "API key stored" : "No API key stored"}
          </span>
        </div>

        <div class="settingsGrid">
          <label class="field">
            <span class="label">API base URL</span>
            <input id="openAiBaseUrl" type="text" value="${esc(state.openAiBaseUrl)}" placeholder="https://api.openai.com" />
          </label>

          <label class="field">
            <span class="label">API key</span>
            <input id="openAiApiKey" type="password" placeholder="Enter new API key to store" />
            <span class="fieldHint">Leave empty to keep the currently stored key.</span>
          </label>
        </div>

        <div class="settingsActionBar">
          <button type="button" class="secondaryAction" id="clearOpenAiSecret">Clear stored API key</button>
        </div>
      </section>

      <section class="panel settingsSection providerSection" id="sapAiSection"${showSapAiSection ? "" : " hidden"}>
        <div class="sectionHeader">
          <div>
            <div class="sectionTitle">SAP AI Core credentials</div>
            <p class="sectionDescription">
              Configure SAP AI Core. The service key is stored securely.
            </p>
          </div>
          <span class="secretState${state.hasSapAiServiceKey ? " ok" : ""}" id="sapAiSecretState">
            ${state.hasSapAiServiceKey ? "Service key stored" : "No service key stored"}
          </span>
        </div>

        <div class="settingsGrid">
          <label class="field">
            <span class="label">Resource group</span>
            <input id="aiCoreResourceGroup" type="text" value="${esc(state.aiCoreResourceGroup)}" placeholder="default" />
          </label>

          <label class="field">
            <span class="label">API version</span>
            <input id="aiCoreApiVersion" type="text" value="${esc(state.aiCoreApiVersion)}" placeholder="2024-12-01-preview" />
          </label>

          <label class="field full">
            <span class="label">Service key JSON</span>
            <textarea id="aiCoreServiceKey" placeholder='{"serviceurls":{"AI_API_URL":"..."},"url":"...","clientid":"...","clientsecret":"..."}'></textarea>
            <span class="fieldHint">Leave empty to keep the currently stored service key.</span>
          </label>
        </div>

        <div class="settingsActionBar">
          <button type="button" class="secondaryAction" id="clearSapAiSecret">Clear stored service key</button>
        </div>
      </section>

      <section class="panel settingsSection">
        <div class="sectionHeader">
          <div>
            <div class="sectionTitle">UI placement</div>
            <p class="sectionDescription">
              Choose where API Metadata Validator should be visible in VS Code.
            </p>
          </div>
        </div>

        <div class="toggleGrid">
          <label class="toggleCard">
            <span class="toggleControl">
              <input id="showActivityBarEntry" type="checkbox"${state.showActivityBarEntry !== false ? " checked" : ""} />
            </span>
            <span class="toggleText">
              <span class="toggleTitle">Show in Activity Bar</span>
              <span class="toggleDesc">Show the AMV entry in the left Activity Bar.</span>
            </span>
          </label>

          <label class="toggleCard">
            <span class="toggleControl">
              <input id="showSecondarySidebarEntry" type="checkbox"${state.showSecondarySidebarEntry !== false ? " checked" : ""} />
            </span>
            <span class="toggleText">
              <span class="toggleTitle">Show in Secondary Sidebar</span>
              <span class="toggleDesc">Show the AMV details view in the right-side Secondary Sidebar.</span>
            </span>
          </label>

          <label class="toggleCard">
            <span class="toggleControl">
              <input id="showStatusBarEntry" type="checkbox"${state.showStatusBarEntry !== false ? " checked" : ""} />
            </span>
            <span class="toggleText">
              <span class="toggleTitle">Show in Status Bar</span>
              <span class="toggleDesc">Show the footer entry for quick AMV access.</span>
            </span>
          </label>
        </div>

        <p class="settingsNote">
          If all entries are hidden, use <strong>API Metadata Validator: Open Agent Settings</strong> from the Command Palette to restore them.
        </p>
      </section>

      <section class="settingsFooter panel">
        <div class="footerText">
          Changes apply to your VS Code user settings.
        </div>
        <div class="actions">
          <button class="primary" id="save" type="button">Save settings</button>
        </div>
        <div class="message" id="message" aria-live="polite"></div>
      </section>
    </section>
  `;
}

export function registerAgentSettingsOpenCommand(open: () => Thenable<void> | Promise<void>): vscode.Disposable {
  return vscode.commands.registerCommand("amv.agent.openSettings", async () => {
    await open();
  });
}
