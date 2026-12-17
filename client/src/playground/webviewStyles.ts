export const PLAYGROUND_WEBVIEW_STYLES = String.raw`
    * { box-sizing: border-box; }

    :root {
      --contrast: var(--vscode-contrastBorder, transparent);
      --bg: var(--vscode-sideBar-background);
      --panelBg: var(--vscode-editorWidget-background, var(--bg));

      /* stronger general borders */
      --border: var(
        --vscode-widget-border,
        var(--vscode-input-border, color-mix(in srgb, var(--fg) 18%, transparent))
      );

      /* dedicated card/panel border with stronger fallback */
      --cardBorder: color-mix(in srgb, var(--border) 55%, var(--fg) 18%);
      --softStroke: color-mix(in srgb, var(--fg) 10%, transparent);
      --fg: var(--vscode-foreground);
      --desc: var(--vscode-descriptionForeground, color-mix(in srgb, var(--fg) 72%, transparent));
      --muted: var(--desc);
      --link: var(--vscode-textLink-foreground);
      --linkActive: var(--vscode-textLink-activeForeground, var(--link));
      --btnBg: var(--vscode-button-secondaryBackground, var(--vscode-button-background));
      --btnFg: var(--vscode-button-secondaryForeground, var(--vscode-button-foreground));
      --btnBgP: var(--vscode-button-background);
      --btnFgP: var(--vscode-button-foreground);
      --inputBg: var(--vscode-input-background);
      --inputFg: var(--vscode-input-foreground);
      --inputBorder: var(--vscode-input-border, var(--border));
      --inputPlaceholder: var(--vscode-input-placeholderForeground, var(--desc));
      --focus: var(--vscode-focusBorder, var(--link));
      --sevErr: var(--vscode-errorForeground, #f14c4c);
      --sevWarn: var(--vscode-editorWarning-foreground, #cca700);
      --sevInfo: var(--vscode-editorInfo-foreground, #3794ff);
      --valid: var(--vscode-testing-iconPassed, #2ea043);
    }

    ::placeholder {
      color: var(--inputPlaceholder);
      opacity: 1;
    }

    button:focus-visible,
    input:focus-visible,
    select:focus-visible,
    summary:focus-visible {
      outline: 1px solid var(--focus);
      outline-offset: 1px;
    }

    body.vscode-high-contrast .panel,
    body.vscode-high-contrast .issueCard,
    body.vscode-high-contrast .issueNestedCard,
    body.vscode-high-contrast .issueGroup,
    body.vscode-high-contrast .card {
      border-color: var(--contrast);
    }

    body {
      margin: 0;
      padding: 10px;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--vscode-font-family);
    }

    .shell {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .panel {
      border: 1px solid var(--cardBorder);
      background: var(--panelBg);
      border-radius: 10px;
      padding: 12px;
      box-shadow: inset 0 0 0 1px var(--softStroke);
    }

    .field { margin: 0; }
    .label {
      font-size: 11px;
      opacity: .8;
      margin-bottom: 6px;
      letter-spacing: .04em;
    }

    select, input[type="text"] {
      width: 100%;
      background: var(--inputBg);
      color: var(--inputFg);
      border: 1px solid color-mix(in srgb, var(--inputBorder) 65%, var(--fg) 18%);
      border-radius: 6px;
      padding: 6px 8px;
      outline: none;
    }

    button {
      border: 1px solid var(--cardBorder);
      background: var(--btnBg);
      color: var(--btnFg);
      padding: 6px 10px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
    }

    button.primary {
      background: var(--btnBgP);
      color: var(--btnFgP);
      border-color: transparent;
    }

    button:disabled {
      opacity: .55;
      cursor: not-allowed;
    }

    .tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 4px;
      border: 1px solid var(--cardBorder);
      border-radius: 10px;
      background: color-mix(in srgb, var(--panelBg) 88%, var(--bg));
      box-shadow: inset 0 0 0 1px var(--softStroke);
    }

    .tab {
      min-width: 0;
      width: 100%;
      text-align: center;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--desc);
      font-weight: 600;
      min-height: 32px;
      padding: 6px 12px;
      transition:
        background-color 120ms ease,
        color 120ms ease,
        border-color 120ms ease,
        box-shadow 120ms ease;
    }

    .tab:hover:not(.active) {
      background: color-mix(in srgb, var(--vscode-toolbar-hoverBackground, var(--panelBg)) 88%, transparent);
      color: var(--fg);
    }

    .tab:active:not(.active) {
      background: color-mix(in srgb, var(--vscode-toolbar-activeBackground, var(--panelBg)) 82%, transparent);
    }

    .tab.active {
      background: var(--vscode-button-background, var(--btnBgP));
      color: var(--vscode-button-foreground, var(--btnFgP));
      border-color: color-mix(in srgb, var(--vscode-button-background, var(--btnBgP)) 72%, var(--cardBorder));
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--vscode-button-background, var(--btnBgP)) 24%, transparent);
    }

    .tab.active:hover {
      background: var(--vscode-button-hoverBackground, var(--vscode-button-background, var(--btnBgP)));
      color: var(--vscode-button-foreground, var(--btnFgP));
    }

    .tabPanel.hidden {
      display: none;
    }

    .docHeader {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }

    .docInfo {
      min-width: 0;
      flex: 1;
    }

    .docTitle {
      font-size: 14px;
      font-weight: 600;
      line-height: 1.35;
      word-break: normal;
      overflow-wrap: anywhere;
    }

    .docMeta {
      margin-top: 4px;
      font-size: 12px;
      opacity: .75;
      line-height: 1.35;
      color: var(--desc);
    }

    .headerActions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
      flex-shrink: 0;
    }

    .chips {
      display: flex;
      gap: 8px;
      margin: 4px 0 12px 0;
      flex-wrap: wrap;
    }

    .chip {
      border-radius: 999px;
      padding: 6px 10px;
      border: 1px solid var(--border);
      display: inline-flex;
      gap: 6px;
      align-items: center;
      justify-content: center;
      min-height: 32px;
      line-height: 1;
    }

    .chip .count {
      font-weight: 700;
    }

    .chip.error, .chip.err {
      color: var(--sevErr);
      border-color: color-mix(in srgb, var(--sevErr) 50%, var(--border));
      background: color-mix(in srgb, var(--sevErr) 10%, transparent);
    }

    .chip.warn {
      color: var(--sevWarn);
      border-color: color-mix(in srgb, var(--sevWarn) 50%, var(--border));
      background: color-mix(in srgb, var(--sevWarn) 10%, transparent);
    }

    .chip.info {
      color: var(--sevInfo);
      border-color: color-mix(in srgb, var(--sevInfo) 50%, var(--border));
      background: color-mix(in srgb, var(--sevInfo) 10%, transparent);
    }

    .chip.off {
      opacity: .5;
    }

    .resultsTop {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 12px;
      flex-wrap: wrap;
    }

    .resultsTop .search {
      flex: 1 1 220px;
      min-width: 0;
      width: 100%;
      display: block;
    }

    .checkboxRow {
      display: flex;
      align-items: center;
      gap: 8px;
      opacity: .92;
    }

    .rulesHead {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 12px;
    }

    .rulesTitleRow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .sectionTitle {
      font-size: 11px;
      opacity: .8;
      letter-spacing: .04em;
      text-transform: uppercase;
    }

    .rulesetLabel {
      font-size: 12px;
      font-weight: 600;
      color: var(--fg);
    }

    .rulesMeta {
      font-size: 12px;
      color: var(--desc);
      line-height: 1.4;
    }

    .rulesBadges {
      display: flex;
      gap: 8px;
      margin: 4px 0 12px 0;
      flex-wrap: wrap;
    }

    .rulesList {
      margin-top: 12px;
    }

    .ruleHeading {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .searchInput {
      width: 100%;
      background: var(--inputBg);
      color: var(--inputFg);
      border: 1px solid var(--inputBorder);
      border-radius: 6px;
      padding: 6px 8px;
      outline: none;
    }

    .countBadge,
    .issueCountBadge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      min-height: 24px;
      padding: 2px 10px;
      border: 1px solid var(--border);
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      background: transparent;
      color: var(--fg);
      flex-shrink: 0;
    }

    .countBadge.error,
    .issueCountBadge.error {
      color: var(--sevErr);
      border-color: color-mix(in srgb, var(--sevErr) 45%, var(--border));
      background: color-mix(in srgb, var(--sevErr) 14%, transparent);
    }

    .countBadge.warning,
    .issueCountBadge.warn {
      color: var(--sevWarn);
      border-color: color-mix(in srgb, var(--sevWarn) 45%, var(--border));
      background: color-mix(in srgb, var(--sevWarn) 14%, transparent);
    }

    .countBadge.info,
    .issueCountBadge.info {
      color: var(--sevInfo);
      border-color: color-mix(in srgb, var(--sevInfo) 45%, var(--border));
      background: color-mix(in srgb, var(--sevInfo) 14%, transparent);
    }

    .countBadge.off {
      opacity: .35;
    }

    .ruleCard {
      padding: 14px 0;
      border-bottom: 1px solid var(--border);
    }

    .ruleCard:first-child {
      padding-top: 0;
    }

    .ruleCard:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }

    .ruleRowTop {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      min-width: 0;
    }

    .ruleDot {
      font-size: 18px;
      line-height: 1;
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transform: translateY(-1px);
    }

    .ruleDot.error {
      color: var(--sevErr);
    }

    .ruleDot.warning {
      color: var(--sevWarn);
    }

    .ruleDot.info {
      color: var(--sevInfo);
    }

    .ruleMain {
      min-width: 0;
      flex: 1;
    }

    .ruleLink {
      border: 0;
      background: transparent;
      padding: 0;
      margin: 0;
      color: var(--link);
      cursor: pointer;
      font-weight: 600;
      text-align: left;
      line-height: 1.4;
      font-size: 13px;
      text-decoration: none;
      display: block;
      flex: 1 1 auto;
      min-width: 0;
      max-width: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .ruleLink:hover {
      color: var(--linkActive);
      text-decoration: underline;
    }

    .ruleDesc {
      margin: 8px 0 10px 0;
      color: var(--desc);
      line-height: 1.5;
      font-size: 12px;
    }

    .ruleDesc p {
      margin: 0 0 8px 0;
    }

    .ruleDesc p:last-child {
      margin-bottom: 0;
    }

    .ruleDesc code {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      padding: 1px 4px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--vscode-textCodeBlock-background) 80%, transparent);
      color: var(--vscode-textPreformat-foreground);
    }

    .ruleDesc strong {
      font-weight: 700;
    }

    .ruleDesc em {
      font-style: italic;
    }

    .ruleFooter {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .ruleFormats {
      font-size: 11px;
      color: var(--desc);
      opacity: 1;
    }

    .severityTag,
    .issueSeverityBadge {
      display: inline-flex;
      align-items: center;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid var(--border);
      background: transparent;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .severityTag.error,
    .issueSeverityBadge.error {
      color: var(--sevErr);
      border-color: color-mix(in srgb, var(--sevErr) 45%, var(--border));
      background: color-mix(in srgb, var(--sevErr) 12%, transparent);
    }

    .severityTag.warning,
    .issueSeverityBadge.warn {
      color: var(--sevWarn);
      border-color: color-mix(in srgb, var(--sevWarn) 45%, var(--border));
      background: color-mix(in srgb, var(--sevWarn) 12%, transparent);
    }

    .severityTag.info,
    .issueSeverityBadge.info {
      color: var(--sevInfo);
      border-color: color-mix(in srgb, var(--sevInfo) 45%, var(--border));
      background: color-mix(in srgb, var(--sevInfo) 12%, transparent);
    }

    .pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 24px;
      min-width: 24px;
      padding: 2px 8px;
      border: 1px solid var(--border);
      border-radius: 999px;
      font-size: 12px;
      line-height: 1;
      text-align: center;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .pill.error,
    .pill.err {
      color: var(--sevErr);
      border-color: color-mix(in srgb, var(--sevErr) 50%, var(--border));
      background: color-mix(in srgb, var(--sevErr) 12%, transparent);
    }

    .pill.warn {
      color: var(--sevWarn);
      border-color: color-mix(in srgb, var(--sevWarn) 50%, var(--border));
      background: color-mix(in srgb, var(--sevWarn) 12%, transparent);
    }

    .pill.info {
      color: var(--sevInfo);
      border-color: color-mix(in srgb, var(--sevInfo) 50%, var(--border));
      background: color-mix(in srgb, var(--sevInfo) 12%, transparent);
    }

    .issueCard {
      border: 1px solid var(--cardBorder);
      border-left-width: 4px;
      border-radius: 8px;
      background: var(--panelBg);
      padding: 12px;
      margin-bottom: 12px;
      cursor: pointer;
      box-shadow: inset 0 0 0 1px var(--softStroke);
    }

    .issueCard:last-child {
      margin-bottom: 0;
    }

    .issueNestedCard {
      position: relative;
      padding: 12px 0 0 12px;
      margin: 12px 0 0 0;
      cursor: pointer;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }

    .issueNestedCard:first-child {
      margin-top: 0;
      padding-top: 0;
    }

    .issueNestedCard + .issueNestedCard {
      border-top: 1px solid color-mix(in srgb, var(--border) 78%, transparent);
    }

    .issueNestedCard::before {
      content: "";
      position: absolute;
      left: 0;
      top: 12px;
      bottom: 0;
      width: 2px;
      border-radius: 999px;
      background: transparent;
      opacity: .95;
    }

    .issueNestedCard:first-child::before {
      top: 0;
    }

    .issueCard.error {
      border-left-color: var(--sevErr);
    }

    .issueCard.warn {
      border-left-color: var(--sevWarn);
    }

    .issueCard.info {
      border-left-color: var(--sevInfo);
    }

    .issueNestedCard.error::before {
      background: var(--sevErr);
    }

    .issueNestedCard.warn::before {
      background: var(--sevWarn);
    }

    .issueNestedCard.info::before {
      background: var(--sevInfo);
    }

    .issueCardHead,
    .issueNestedHead {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }

    .issueTitleLink {
      border: 0;
      background: transparent;
      padding: 0;
      margin: 0;
      color: var(--link);
      font-size: 13px;
      font-weight: 700;
      line-height: 1.4;
      text-align: left;
      cursor: pointer;
    }

    .issueTitleText {
      padding: 0;
      margin: 0;
      color: var(--fg);
      font-size: 13px;
      font-weight: 700;
      line-height: 1.4;
      text-align: left;
    }

    .issueTitleLink:hover,
    .issueLineLink:hover {
      color: var(--linkActive);
      text-decoration: underline;
    }

    .issueMessage {
      margin-top: 10px;
      font-size: 13px;
      line-height: 1.6;
      color: var(--fg);
    }

    .issueSuggestionBox {
      margin-top: 10px;
      border: 1px solid color-mix(in srgb, var(--border) 78%, transparent);
      border-radius: 8px;
      background: color-mix(in srgb, var(--inputBg) 84%, transparent);
      padding: 10px;
    }

    .issueSuggestionText {
      font-size: 12px;
      line-height: 1.55;
      color: var(--desc);
    }

    .issueSuggestionText strong {
      color: var(--fg);
      font-weight: 700;
    }

    .issueSuggestionQuoted {
      font-style: italic;
      color: var(--fg);
    }

    .issueSuggestionActions {
      margin-top: 8px;
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .issueSuggestionButton {
      border: 1px solid transparent;
      background: var(--btnBgP);
      color: var(--btnFgP);
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .issueSuggestionButton:hover {
      background: var(--vscode-button-hoverBackground, var(--btnBgP));
    }

    .issueDivider {
      height: 1px;
      background: var(--border);
      margin: 14px 0 10px;
      opacity: .9;
    }

    .issueMeta,
    .issueLinesBlock {
      font-size: 12px;
      line-height: 1.6;
      color: var(--desc);
    }

    .issueMetaLabel,
    .issueLinesLabel {
      font-weight: 600;
      color: var(--desc);
    }

    .issueLinesValue {
      margin-top: 4px;
      display: block;
      word-break: break-word;
    }

    .issueLineLink {
      border: 0;
      background: transparent;
      padding: 0;
      margin: 0;
      color: var(--link);
      font-size: 12px;
      line-height: 1.6;
      text-align: left;
      cursor: pointer;
    }

    .issueLineSeparator {
      color: var(--desc);
    }

    .issueShowMoreRow {
      margin-top: 8px;
    }

    .issueShowMore {
      border: 1px solid transparent;
      background: var(--btnBgP);
      color: var(--btnFgP);
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
    }

    .issueGroup {
      margin-bottom: 12px;
      border: 1px solid var(--cardBorder);
      border-radius: 8px;
      background: var(--panelBg);
      overflow: hidden;
      box-shadow: inset 0 0 0 1px var(--softStroke);
    }

    .issueGroup:last-child {
      margin-bottom: 0;
    }

    .issueGroup > summary {
      list-style: none;
    }

    .issueGroup > summary::-webkit-details-marker {
      display: none;
    }

    .issueGroupSummary {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      cursor: pointer;
      user-select: none;
    }

    .issueGroupCaret {
      font-size: 11px;
      color: var(--desc);
      opacity: 1;
      transform-origin: center;
      transition: transform .15s ease;
    }

    .issueGroup[open] .issueGroupCaret {
      transform: rotate(90deg);
    }

    .issueGroupTitle {
      min-width: 0;
      flex: 1;
      font-size: 13px;
      font-weight: 600;
      color: var(--fg);
    }

    .issueGroupBody {
      padding: 0 12px 12px;
    }

    .headerActions button {
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    details {
      margin-top: 2px;
    }

    summary {
      cursor: pointer;
      user-select: none;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .muted {
      opacity: .75;
    }

    .empty {
      border: 1px dashed var(--border);
      border-radius: 10px;
      padding: 14px;
      opacity: .85;
      line-height: 1.4;
    }

    .validState {
      min-height: 220px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      border-radius: 12px;
      text-align: center;
    }

    .validIcon {
      width: 56px;
      height: 56px;
      border-radius: 999px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--valid);
      background: color-mix(in srgb, var(--valid) 18%, transparent);
      box-shadow: 0 0 0 0 color-mix(in srgb, var(--valid) 22%, transparent);
      animation: validPulse 1.8s ease-in-out infinite;
    }

    .validIcon::before {
      content: '✓';
      font-size: 30px;
      line-height: 1;
      font-weight: 700;
    }

    .validTitle {
      font-size: 16px;
      font-weight: 600;
    }

    .validMeta {
      font-size: 12px;
      opacity: .75;
    }

    @keyframes validPulse {
      0% {
        transform: scale(.96);
        box-shadow: 0 0 0 0 color-mix(in srgb, var(--valid) 22%, transparent);
      }
      70% {
        transform: scale(1);
        box-shadow: 0 0 0 12px transparent;
      }
      100% {
        transform: scale(.96);
        box-shadow: 0 0 0 0 transparent;
      }
    }

    .settingsShell {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .settingsHero {
      padding: 16px;
    }

    .settingsHeader {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }

    .settingsIntro {
      min-width: 0;
      max-width: 720px;
    }

    .settingsEyebrow {
      margin-bottom: 6px;
      color: var(--desc);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .settingsMetaList {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 14px;
    }

    .settingsBadge {
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      padding: 3px 8px;
      border: 1px solid var(--border);
      border-radius: 999px;
      color: var(--desc);
      background: color-mix(in srgb, var(--inputBg) 76%, transparent);
      font-size: 11px;
      line-height: 1.2;
    }

    .settingsSection {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .sectionHeader {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
    }

    .sectionDescription {
      margin: 4px 0 0;
      color: var(--desc);
      font-size: 12.5px;
      line-height: 1.45;
      max-width: 680px;
    }

    .secondaryAction {
      flex-shrink: 0;
    }

    .settingsGrid {
      display: grid;
      gap: 14px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      margin: 0;
    }

    .field.full {
      grid-column: 1 / -1;
    }

    .fieldHint {
      color: var(--desc);
      font-size: 12px;
      line-height: 1.4;
    }

    .toggleGrid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .toggleCard {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr);
      align-items: start;
      column-gap: 12px;
      min-height: 80px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: color-mix(in srgb, var(--inputBg) 78%, transparent);
      transition:
        border-color 120ms ease,
        background-color 120ms ease;
    }

    .toggleCard:hover {
      border-color: color-mix(in srgb, var(--focus) 38%, var(--border));
      background: color-mix(in srgb, var(--inputBg) 88%, var(--panelBg));
    }

    .toggleControl {
      width: 20px;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding-top: 2px;
    }

    .toggleControl input {
      width: 14px;
      height: 14px;
      margin: 0;
      flex: 0 0 auto;
    }

    .toggleText {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .toggleTitle {
      font-size: 13px;
      font-weight: 600;
      line-height: 1.35;
    }

    .toggleDesc {
      color: var(--desc);
      font-size: 12px;
      line-height: 1.45;
    }

    .settingsShell textarea,
    .settingsShell input:not([type="checkbox"]),
    .settingsShell select {
      width: 100%;
      background: var(--inputBg);
      color: var(--inputFg);
      border: 1px solid color-mix(in srgb, var(--inputBorder) 65%, var(--fg) 18%);
      border-radius: 6px;
      padding: 7px 9px;
      outline: none;
      font: inherit;
    }

    .settingsShell textarea {
      min-height: 140px;
      resize: vertical;
      font-family: var(--vscode-editor-font-family, var(--vscode-font-family));
    }

    .settingsShell .title {
      margin: 0;
      font-size: 20px;
      font-weight: 650;
      line-height: 1.3;
    }

    .settingsShell .subtitle {
      margin: 6px 0 0;
      color: var(--desc);
      font-size: 13px;
      line-height: 1.5;
      max-width: 720px;
    }

    .settingsShell .sectionTitle {
      margin: 0;
      color: var(--fg);
      font-size: 13px;
      font-weight: 650;
      letter-spacing: 0;
      text-transform: none;
    }

    .settingsShell .label {
      color: var(--fg);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0;
      text-transform: none;
    }

    .settingsShell .secretState {
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      padding: 3px 8px;
      border: 1px solid var(--border);
      border-radius: 999px;
      color: var(--desc);
      background: color-mix(in srgb, var(--inputBg) 76%, transparent);
      font-size: 11px;
      line-height: 1.2;
    }

    .settingsShell .secretState.ok {
      color: var(--valid);
      border-color: color-mix(in srgb, var(--valid) 45%, var(--border));
      background: color-mix(in srgb, var(--valid) 10%, transparent);
    }

    .settingsActionBar {
      display: flex;
      justify-content: flex-start;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 2px;
    }

    .settingsNote {
      margin: 0;
      color: var(--desc);
      font-size: 12px;
      line-height: 1.45;
    }

    .settingsFooter {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 12px;
    }

    .footerText {
      color: var(--desc);
      font-size: 12px;
      line-height: 1.4;
    }

    .settingsShell .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }

    .settingsShell .message {
      grid-column: 1 / -1;
      min-height: 20px;
      color: var(--desc);
      font-size: 13px;
      line-height: 1.4;
    }

    .providerSection[hidden] {
      display: none !important;
    }

    @media (max-width: 520px) {
      body {
        padding: 8px;
      }

      .shell {
        gap: 10px;
      }

      .panel {
        padding: 10px;
        border-radius: 8px;
      }

      .tabs {
        gap: 4px;
        padding: 4px;
      }

      .tab {
        min-width: 0;
        min-height: 30px;
        padding: 6px 8px;
      }

      .docHeader {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
      }

      .docInfo {
        width: 100%;
      }

      .headerActions {
        width: 100%;
        justify-content: stretch;
      }

      .headerActions button {
        flex: 1 1 0;
      }

      .chips {
        gap: 6px;
      }

      .chip {
        min-height: 30px;
        padding: 6px 8px;
      }

      .resultsTop {
        flex-direction: column;
        align-items: stretch;
      }

      .resultsTop .search {
        width: 100%;
        flex: 0 0 auto;
      }

      .resultsTop input[type="text"] {
        width: 100%;
        min-height: 34px;
      }

      .checkboxRow {
        justify-content: flex-start;
      }

      .issueCard,
      .issueGroup {
        border-radius: 8px;
      }

      .issueCard {
        padding: 10px;
      }

      .issueNestedCard {
        padding: 10px 0 0 10px;
      }

      .issueNestedCard:first-child {
        padding-top: 0;
      }

      .rulesBadges {
        gap: 6px;
      }

      .issueCardHead,
      .issueNestedHead,
      .issueGroupSummary {
        align-items: flex-start;
      }

      .ruleLink,
      .issueTitleLink,
      .issueTitleText,
      .issueGroupTitle {
        overflow-wrap: anywhere;
        word-break: break-word;
        white-space: normal;
      }

      .issueMessage,
      .ruleDesc,
      .issueLinesValue {
        overflow-wrap: anywhere;
        word-break: break-word;
      }

      .severityTag,
      .issueSeverityBadge {
        max-width: 100%;
      }

      .issueGroupBody {
        padding: 0 10px 10px;
      }

      .pill,
      .countBadge,
      .issueCountBadge,
      .severityTag,
      .issueSeverityBadge {
        min-width: 0;
      }

      .pill {
        min-width: 0;
      }

      .validState {
        min-height: 180px;
        gap: 12px;
      }

      .validIcon {
        width: 48px;
        height: 48px;
      }

      .validIcon::before {
        font-size: 26px;
      }
      .rulesList {
        max-height: none;
      }

      .ruleCard {
        padding: 12px 0;
      }

      .ruleDesc {
        font-size: 12px;
      }

      .grid,
      .settingsGrid,
      .toggleGrid {
        grid-template-columns: 1fr;
      }

      .settingsFooter {
        grid-template-columns: 1fr;
      }

      .settingsShell .actions {
        justify-content: stretch;
      }

      .settingsShell .actions button {
        width: 100%;
      }

      .settingsHeader {
        flex-direction: column;
        align-items: stretch;
      }

      .secondaryAction {
        width: 100%;
      }

      .toggleCard {
        min-height: 0;
        padding: 12px;
      }
    }
    @media (max-width: 360px) {
      body {
        padding: 6px;
      }

      .panel {
        padding: 8px;
      }

      .docTitle {
        font-size: 13px;
        line-height: 1.3;
      }

      .docMeta,
      .rulesMeta,
      .ruleDesc,
      .issueMessage,
      .issueMeta,
      .issueLinesBlock {
        font-size: 11px;
        line-height: 1.5;
      }

      .issueCardHead,
      .issueNestedHead,
      .ruleRowTop {
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
      }

      .ruleMain {
        width: 100%;
      }

      .ruleLink,
      .issueTitleLink,
      .issueTitleText {
        display: block;
        width: 100%;
        min-width: 0;
        overflow-wrap: anywhere;
        word-break: break-word;
        white-space: normal;
        font-size: 12px;
        line-height: 1.35;
      }

      .severityTag,
      .issueSeverityBadge {
        align-self: flex-start;
        max-width: 100%;
      }

      .issueMessage,
      .ruleDesc {
        overflow-wrap: anywhere;
        word-break: break-word;
      }

      .issueGroupSummary {
        align-items: flex-start;
        gap: 6px;
      }

      .issueGroupTitle {
        min-width: 0;
        overflow-wrap: anywhere;
        word-break: break-word;
        line-height: 1.35;
        font-size: 12px;
      }

      .issueLinesValue {
        overflow-wrap: anywhere;
        word-break: break-word;
      }

      .issueLineLink {
        font-size: 11px;
      }

      .chip {
        min-height: 28px;
        padding: 5px 7px;
        font-size: 11px;
      }

      .countBadge,
      .issueCountBadge,
      .pill,
      .severityTag,
      .issueSeverityBadge {
        font-size: 11px;
      }

      .ruleCard {
        padding: 10px 0;
      }

      .issueCard {
        padding: 8px;
      }

      .issueNestedCard {
        padding: 8px 0 0 8px;
      }

      .issueNestedCard:first-child {
        padding-top: 0;
      }

      .issueGroupBody {
        padding: 0 8px 8px;
      }
    }
`;
