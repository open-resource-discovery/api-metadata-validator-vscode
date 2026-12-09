export function renderPlaygroundClientScript(renderAgentSettingsPageRuntime: string): string {
  return String.raw`
    const vscode = acquireVsCodeApi();
    let state = null;
    let qTimer = null;
    let activeTab = 'results';

    ${renderAgentSettingsPageRuntime}

    function renderDetailsPage() {
      return [
        '<div class="shell">',
        '  <div class="panel">',
        '    <div class="field">',
        '      <div class="label">POLICY LEVEL</div>',
        '      <select id="policy"></select>',
        '    </div>',
        '  </div>',
        '',
        '  <div class="tabs" role="tablist" aria-label="API Metadata Validator sections">',
        '    <button class="tab active" id="tabResults" data-tab="results" role="tab" aria-selected="true" aria-controls="resultsPanel" tabindex="0">',
        '      Results',
        '    </button>',
        '    <button class="tab" id="tabRules" data-tab="rules" role="tab" aria-selected="false" aria-controls="rulesPanel" tabindex="-1">',
        '      Rules',
        '    </button>',
        '  </div>',
        '',
        '  <section class="tabPanel" id="resultsPanel">',
        '    <div class="panel">',
        '      <div class="docHeader">',
        '        <div class="docInfo">',
        '          <div class="label">ACTIVE DOCUMENT</div>',
        '          <div class="docTitle" id="activeFileLabel">No active file</div>',
        '          <div class="docMeta" id="activeFileMeta"></div>',
        '        </div>',
        '',
        '        <div class="headerActions">',
        '          <button id="btnApplyAllFixesFile">Apply all fixes</button>',
        '          <button id="btnResetView">Reset view</button>',
        '        </div>',
        '      </div>',
        '',
        '      <div class="chips" id="severityChips">',
        '        <button class="chip err" data-sev="error"><span>Error</span><span class="count" id="cErr">0</span></button>',
        '        <button class="chip warn" data-sev="warn"><span>Warning</span><span class="count" id="cWarn">0</span></button>',
        '        <button class="chip info" data-sev="info"><span>Info</span><span class="count" id="cInfo">0</span></button>',
        '      </div>',
        '',
        '      <div class="resultsTop" id="resultsToolbar">',
        '        <input class="search" id="search" type="text" placeholder="Search findings..." />',
        '        <label class="checkboxRow"><input id="fixOnly" type="checkbox" /> Fixable only</label>',
        '      </div>',
        '',
        '      <div id="results"></div>',
        '    </div>',
        '  </section>',
        '',
        '  <section class="tabPanel hidden" id="rulesPanel">',
        '    <div class="panel">',
        '      <div class="rulesHead">',
        '        <div class="rulesTitleRow">',
        '          <div class="sectionTitle">Rules</div>',
        '          <div id="rulesetLabel" class="rulesetLabel"></div>',
        '        </div>',
        '        <div id="rulesBadges" class="rulesBadges"></div>',
        '        <div id="rulesetMeta" class="rulesMeta"></div>',
        '      </div>',
        '      <input id="rulesSearch" class="searchInput" type="text" placeholder="Search rules..." />',
        '      <div id="rulesList" class="rulesList"></div>',
        '    </div>',
        '  </section>',
        '</div>',
      ].join('\n');
    }

    function renderCurrentPage() {
      const app = $('app');
      if (!app || !state) return;

      if (state.page === 'agentSettings' && state.agentSettings) {
        app.innerHTML = renderAgentSettingsPage(state.agentSettings);
      } else {
        app.innerHTML = renderDetailsPage();
      }
    }

    const expandedIssueLineGroups = new Set();

    const $ = (id) => document.getElementById(id);

    function closestFromEventTarget(target, selector) {
      return target instanceof Element ? target.closest(selector) : null;
    }

    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;', "'":'&#39;' }[c]));
    }

    function groupByRule(issues) {
      const map = new Map();
      for (const i of issues) {
        const k = i.code || 'unknown';
        const arr = map.get(k) || [];
        arr.push(i);
        map.set(k, arr);
      }
      return map;
    }

    function rank(sev) {
      return sev === 'error' ? 3 : sev === 'warn' ? 2 : 1;
    }

    function worst(list) {
      let w = 'info';
      for (const i of list) {
        if (rank(i.severity) > rank(w)) w = i.severity;
      }
      return w;
    }

    function loc(i) {
      const l = (i.range?.start?.line ?? 0) + 1;
      const c = (i.range?.start?.character ?? 0) + 1;
      return l + ':' + c;
    }

    function setChip(el, on) {
      if (!el) return;
      if (!on) el.classList.add('off');
      else el.classList.remove('off');
    }

    function setTab(tab) {
      activeTab = tab === 'rules' ? 'rules' : 'results';
      syncTabs();
    }

    function syncTabs() {
      const resultsActive = activeTab === 'results';
      const rulesActive = activeTab === 'rules';

      $('tabResults').classList.toggle('active', resultsActive);
      $('tabRules').classList.toggle('active', rulesActive);

      $('tabResults').setAttribute('aria-selected', String(resultsActive));
      $('tabRules').setAttribute('aria-selected', String(rulesActive));

      $('tabResults').setAttribute('tabindex', resultsActive ? '0' : '-1');
      $('tabRules').setAttribute('tabindex', rulesActive ? '0' : '-1');

      $('resultsPanel').classList.toggle('hidden', !resultsActive);
      $('rulesPanel').classList.toggle('hidden', !rulesActive);
    }

    function policyLabel(id) {
      const match = (state?.policyOptions ?? []).find((p) => p.id === id);
      return match ? match.label : id;
    }

    function ruleSeverityLabel(sev) {
      if (sev === 'warn') return 'WARNING';
      return String(sev || 'info').toUpperCase();
    }

    function ruleSeverityUi(sev) {
      if (sev === 'error') return { key: 'error', label: 'ERROR' };
      if (sev === 'warn') return { key: 'warning', label: 'WARNING' };
      return { key: 'info', label: 'INFO' };
    }

    function badgeHtml(type, value, enabled) {
      if (!value) return '';
      return '<button class="countBadge ' + esc(type) + (enabled ? '' : ' off') + '" data-severity="' + esc(type) + '">' +
        esc(String(value)) +
      '</button>';
    }

    function replaceDelimited(text, delimiter, openTag, closeTag) {
      let out = '';
      let cursor = 0;

      while (cursor < text.length) {
        const start = text.indexOf(delimiter, cursor);
        if (start === -1) {
          out += text.slice(cursor);
          break;
        }

        const end = text.indexOf(delimiter, start + delimiter.length);
        if (end === -1) {
          out += text.slice(cursor);
          break;
        }

        out += text.slice(cursor, start);
        out += openTag + text.slice(start + delimiter.length, end) + closeTag;
        cursor = end + delimiter.length;
      }

      return out;
    }

    function renderInlineMarkdown(text) {
      let out = esc(String(text ?? ''));
      out = replaceDelimited(out, String.fromCharCode(96), '<code>', '</code>');
      out = replaceDelimited(out, '**', '<strong>', '</strong>');
      out = replaceDelimited(out, '*', '<em>', '</em>');
      return out;
    }

    function renderRuleDescription(text) {
      const raw = String(text ?? '').trim();
      if (!raw) return '<p>No description available.</p>';

      return raw
        .split(/\\n\\s*\\n/)
        .map((part) => '<p>' + renderInlineMarkdown(part.trim()) + '</p>')
        .join('');
    }

    function compareIssuesByLocation(a, b) {
      const aLine = a.range?.start?.line ?? 0;
      const bLine = b.range?.start?.line ?? 0;
      if (aLine !== bLine) return aLine - bLine;

      const aChar = a.range?.start?.character ?? 0;
      const bChar = b.range?.start?.character ?? 0;
      return aChar - bChar;
    }

    function bucketIssuesByMessage(issues) {
      const map = new Map();

      for (const issue of issues) {
        const key = [
          issue.message || '',
          issue.documentationUrl || '',
          issue.severity || '',
        ].join('::');

        const arr = map.get(key) || [];
        arr.push(issue);
        map.set(key, arr);
      }

      return [...map.values()].map((list) => list.slice().sort(compareIssuesByLocation));
    }

    function severityLabel(sev) {
      return sev === 'warn' ? 'WARNING' : String(sev || 'info').toUpperCase();
    }

    function renderIssueMessage(text) {
      return renderInlineMarkdown(String(text ?? ''));
    }

    function renderIssueTitle(issue) {
      return issue.documentationUrl
        ? '<button type="button" class="issueTitleLink" data-action="openDocs" data-id="' + esc(issue.id) + '">' + esc(issue.code) + '</button>'
        : '<span class="issueTitleText">' + esc(issue.code) + '</span>';
    }

    function renderIssueLine(issue) {
      return '<button type="button" class="issueLineLink" data-action="openIssue" data-id="' + esc(issue.id) + '">' + esc(loc(issue)) + '</button>';
    }

    function renderIssueSuggestion(issue) {
      if (!issue?.suggestion?.replacementText) {
        return '';
      }

      const replacement = String(issue.suggestion.replacementText ?? '').trim();
      if (!replacement) {
        return '';
      }

      return '<div class="issueSuggestionBox">' +
        '<div class="issueSuggestionText">' +
          '<strong>Replace</strong> ' +
          '<span class="issueSuggestionQuoted">"' + esc(issue.message) + '"</span> ' +
          '<strong>with</strong> ' +
          '<span class="issueSuggestionQuoted">"' + esc(replacement) + '"</span>' +
        '</div>' +
        '<div class="issueSuggestionActions">' +
          '<button type="button" class="issueSuggestionButton" data-action="applyFix" data-id="' + esc(issue.id) + '">' +
            'Accept suggestion' +
          '</button>' +
        '</div>' +
      '</div>';
    }

    function renderSingleIssueCard(issue) {
      const sevClass = esc(issue.severity);

      return '<div class="issueCard ' + sevClass + '" data-action="openIssue" data-id="' + esc(issue.id) + '">' +
        '<div class="issueCardHead">' +
          renderIssueTitle(issue) +
          '<span class="issueSeverityBadge ' + sevClass + '">' + esc(severityLabel(issue.severity)) + '</span>' +
        '</div>' +
        '<div class="issueMessage">' + renderIssueMessage(issue.message) + '</div>' +
        renderIssueSuggestion(issue) +
        '<div class="issueDivider"></div>' +
        '<div class="issueMeta">' +
          '<span class="issueMetaLabel">Line:</span> ' +
          renderIssueLine(issue) +
        '</div>' +
      '</div>';
    }

    function renderGroupedIssueLines(issues, groupKey) {
      const expanded = expandedIssueLineGroups.has(groupKey);
      const visibleCount = expanded ? issues.length : Math.min(issues.length, 10);
      const hiddenCount = issues.length - visibleCount;

      const lines = issues
        .slice(0, visibleCount)
        .map((issue) => renderIssueLine(issue))
        .join('<span class="issueLineSeparator">, </span>');

      const toggleLabel =
        hiddenCount > 0
          ? 'Show ' + hiddenCount + ' more'
          : expanded && issues.length > 10
            ? 'Show less'
            : '';

      return '<div class="issueLinesBlock">' +
        '<div class="issueLinesLabel">Lines:</div>' +
        '<div class="issueLinesValue">' + lines + '</div>' +
        (toggleLabel
          ? '<div class="issueShowMoreRow">' +
              '<button type="button" class="issueShowMore" data-action="toggleIssueLines" data-group="' + esc(groupKey) + '">' + esc(toggleLabel) + '</button>' +
            '</div>'
          : '') +
      '</div>';
    }

    function renderNestedIssueCard(issues, groupKey) {
      const first = issues[0];
      const sevClass = esc(first.severity);

      return '<div class="issueNestedCard ' + sevClass + '" data-action="openIssue" data-id="' + esc(first.id) + '">' +
        '<div class="issueNestedHead">' +
          renderIssueTitle(first) +
        '</div>' +
        '<div class="issueMessage">' + renderIssueMessage(first.message) + '</div>' +
        renderIssueSuggestion(first) +
        '<div class="issueDivider"></div>' +
        renderGroupedIssueLines(issues, groupKey) +
      '</div>';
    }

    function renderIssueGroup(group, groupIndex) {
      const buckets = bucketIssuesByMessage(group.list);
      const sevClass = esc(group.sev);

      return '<details class="issueGroup" open>' +
        '<summary class="issueGroupSummary">' +
          '<span class="issueGroupCaret">▸</span>' +
          '<span class="issueGroupTitle">' + esc(group.code) + '</span>' +
          '<span class="issueCountBadge ' + sevClass + '">' + esc(String(group.list.length)) + '</span>' +
        '</summary>' +
        '<div class="issueGroupBody">' +
          buckets.map((issues, bucketIndex) => {
            return renderNestedIssueCard(
              issues,
              group.code + '::' + groupIndex + '::' + bucketIndex,
            );
          }).join('') +
        '</div>' +
      '</details>';
    }

    function renderRules() {
      $('rulesetLabel').textContent = policyLabel(state.selectedPolicy || 'sap:core:v1');

      const rulesState = state.rules || {
        items: [],
        isLoading: false,
        error: null,
        counts: { error: 0, warning: 0, info: 0 },
        enabledSeverities: ['error', 'warning', 'info'],
        query: '',
      };

      const counts = rulesState.counts || { error: 0, warning: 0, info: 0 };
      const enabled = new Set(rulesState.enabledSeverities || []);
      const allVisibleRules = Array.isArray(rulesState.items) ? rulesState.items : [];
      const totalFilteredRules = counts.error + counts.warning + counts.info;

      $('rulesSearch').value = rulesState.query || '';
      $('rulesSearch').disabled = !!rulesState.isLoading || !!rulesState.error;

      const documentTypeLabel =
        state?.meta?.documentType && state.meta.documentType !== 'unknown'
          ? (state.meta.documentTypeLabel || state.meta.documentType)
          : null;

      const metaParts = [];
      if (documentTypeLabel) {
        metaParts.push('Filtered by document type: ' + documentTypeLabel);
      } else {
        metaParts.push('Showing rules for the selected ruleset.');
      }
      if (!rulesState.isLoading && !rulesState.error && totalFilteredRules > 0) {
        metaParts.push(String(allVisibleRules.length) + ' shown');
      }

      $('rulesetMeta').textContent = rulesState.isLoading
        ? 'Loading rules...'
        : rulesState.error
          ? rulesState.error
          : metaParts.join(' • ');

      $('rulesBadges').innerHTML =
        badgeHtml('error', counts.error, enabled.has('error')) +
        badgeHtml('warning', counts.warning, enabled.has('warning')) +
        badgeHtml('info', counts.info, enabled.has('info'));

      if (rulesState.isLoading && totalFilteredRules === 0) {
        $('rulesList').innerHTML = '<div class="empty">Loading rules for the selected ruleset...</div>';
        return;
      }

      if (rulesState.error) {
        $('rulesList').innerHTML = '<div class="empty">' + esc(rulesState.error) + '</div>';
        return;
      }

      $('rulesList').innerHTML = allVisibleRules.length
        ? allVisibleRules.map((r) => {
            const description = r.description || 'No description available.';
            const url = r.documentationUrl || '';
            const sev = ruleSeverityUi(r.severity);
            const formats = Array.isArray(r.formats) && r.formats.length
              ? r.formats.join(', ')
              : '';

            return '<div class="ruleCard">' +
              '<div class="ruleRowTop">' +
                '<div class="ruleMain">' +
                  '<div class="ruleHeading">' +
                    '<span class="ruleDot ' + esc(sev.key) + '">•</span>' +
                    '<button type="button" class="ruleLink"' +
                      (url ? ' data-url="' + esc(url) + '"' : '') +
                    '>' + esc(r.code) + '</button>' +
                  '</div>' +
                  '<div class="ruleDesc">' + renderRuleDescription(description) + '</div>' +
                  '<div class="ruleFooter">' +
                    '<span class="severityTag ' + esc(sev.key) + '">' + esc(sev.label) + '</span>' +
                    (formats ? '<span class="ruleFormats">' + esc(formats) + '</span>' : '') +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>';
          }).join('')
        : '<div class="empty">No rules found for the current configuration.</div>';
    }

    function renderResults() {
      const res = $('results');

      if (!state.validation?.hasActiveFile) {
        res.innerHTML = '<div class="empty">No active file.</div>';
        return;
      }

      if (!state.validation?.isSupported) {
        res.innerHTML = '<div class="empty">The active file is unsupported or not relevant for API Metadata Validator.</div>';
        return;
      }

      if (state.validation?.isValid) {
        res.innerHTML =
          '<div class="validState">' +
            '<div class="validIcon" aria-hidden="true"></div>' +
            '<div class="validTitle">Document is valid</div>' +
            '<div class="validMeta">No findings for the active supported document.</div>' +
          '</div>';
        return;
      }

      if (!state.validation?.hasResult) {
        res.innerHTML = '<div class="empty">Waiting for validation result...</div>';
        return;
      }

      if (!state.issues.length) {
        res.innerHTML = '<div class="empty">No findings match the current filter.</div>';
        return;
      }

      const byRule = groupByRule(state.issues);
      const groups = [...byRule.entries()].map(([code, list]) => ({ code, list, sev: worst(list) }));

      res.innerHTML = groups.map((group, groupIndex) => {
        if (group.list.length === 1) {
          return renderSingleIssueCard(group.list[0]);
        }

        return renderIssueGroup(group, groupIndex);
      }).join('');
    }

    function render() {
      if (!state) return;

      renderCurrentPage();

      if (state.page === 'agentSettings') {
        const msg = $('message');
        if (msg) {
          msg.textContent = state.uiMessage || '';
        }
        return;
      }

      syncTabs();

      const pol = $('policy');
      const optionsKey = JSON.stringify(state.policyOptions);
      if (pol.dataset.optionsKey !== optionsKey) {
        pol.replaceChildren(...state.policyOptions.map((p) => new Option(p.label, p.id)));
        pol.dataset.optionsKey = optionsKey;
      }
      pol.value = state.selectedPolicy || 'sap:core:v1';

      $('activeFileLabel').textContent = state.activeLabel || 'No active file';

      let metaText = '';
      if (!state.validation?.hasActiveFile) {
        metaText = 'Open a supported API Metadata Validator document to inspect details.';
      } else if (!state.validation?.isSupported) {
        metaText = 'Unsupported or irrelevant file for API Metadata Validator.';
      } else if (!state.meta) {
        metaText = 'Supported document · waiting for validation.';
      } else {
        const parts = [];
        if (state.meta.documentTypeLabel) parts.push(state.meta.documentTypeLabel);
        if (state.meta.fileType) parts.push(state.meta.fileType);
        metaText = parts.join(' • ');
      }
      $('activeFileMeta').textContent = metaText;

      const showResultsControls =
        !!state.validation?.isSupported &&
        !!state.validation?.hasResult &&
        !state.validation?.isValid;

      $('severityChips').style.display = showResultsControls ? 'flex' : 'none';
      $('resultsToolbar').style.display = showResultsControls ? 'flex' : 'none';

      $('btnApplyAllFixesFile').disabled =
        !state.validation?.isSupported ||
        !state.validation?.hasResult ||
        !state.validation?.unfilteredFixable;

      $('cErr').textContent = String(state.counts.error);
      $('cWarn').textContent = String(state.counts.warn);
      $('cInfo').textContent = String(state.counts.info);

      const sev = state.filter.severities;
      setChip(document.querySelector('.chip.err'), !!sev.error);
      setChip(document.querySelector('.chip.warn'), !!sev.warn);
      setChip(document.querySelector('.chip.info'), !!sev.info);

      $('search').value = state.filter.query ?? '';
      $('fixOnly').checked = !!state.filter.fixableOnly;

      renderResults();
      renderRules();
    }

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg?.type === 'state') {
        state = msg.state;
        render();
      }
    });

    document.addEventListener('click', (e) => {
      const tabButton = closestFromEventTarget(e.target, 'button[data-tab]');
      if (tabButton) {
        setTab(tabButton.getAttribute('data-tab'));
        return;
      }

      const sevButton = closestFromEventTarget(e.target, '#severityChips button[data-sev]');
      if (sevButton) {
        vscode.postMessage({ type: 'toggleSeverity', severity: sevButton.getAttribute('data-sev') });
        return;
      }

      const ruleLink = closestFromEventTarget(e.target, '.ruleLink[data-url]');
      if (ruleLink) {
        e.preventDefault();
        const url = ruleLink.getAttribute('data-url');
        if (url) {
          vscode.postMessage({ type: 'openRuleDocs', url });
        }
        return;
      }

      const badge = closestFromEventTarget(e.target, '.countBadge');
      if (badge) {
        const severity = badge.getAttribute('data-severity');
        if (severity) {
          vscode.postMessage({ type: 'toggleRuleSeverity', severity });
        }
        return;
      }

      const toggle = closestFromEventTarget(e.target, '[data-action="toggleIssueLines"]');
      if (toggle) {
        e.preventDefault();
        const groupKey = toggle.getAttribute('data-group');
        if (!groupKey) return;

        if (expandedIssueLineGroups.has(groupKey)) {
          expandedIssueLineGroups.delete(groupKey);
        } else {
          expandedIssueLineGroups.add(groupKey);
        }

        renderResults();
        return;
      }

      const issueAction = closestFromEventTarget(e.target, '[data-action]');
      if (issueAction) {
        const action = issueAction.getAttribute('data-action');
        const id = issueAction.getAttribute('data-id');
        if (!action) return;

        if (action === 'openIssue') vscode.postMessage({ type: 'openIssue', id });
        if (action === 'openDocs') vscode.postMessage({ type: 'openDocs', id });
        if (action === 'applyFix') vscode.postMessage({ type: 'applyFix', id });
        return;
      }

      const applyAll = closestFromEventTarget(e.target, '#btnApplyAllFixesFile');
      if (applyAll) {
        vscode.postMessage({ type: 'applyAllFixesSelected' });
        return;
      }

      const resetView = closestFromEventTarget(e.target, '#btnResetView');
      if (resetView) {
        vscode.postMessage({ type: 'clearFilter' });
        return;
      }

      const backToDetails = closestFromEventTarget(e.target, '#backToDetails');
      if (backToDetails) {
        vscode.postMessage({ type: 'openDetails' });
        return;
      }

      const saveSettings = closestFromEventTarget(e.target, '#save');
      if (saveSettings) {
        vscode.postMessage({
          type: 'saveAgentSettings',
          value: {
            enabled: $('enabled')?.checked ?? false,
            provider: $('provider')?.value ?? 'none',
            model: $('model')?.value ?? '',
            temperature: Number($('temperature')?.value || 0),
            rateLimitRequestsPerMinute: Number($('rpm')?.value || 60),
            enableInEditor: $('enableInEditor')?.checked ?? false,
            enableInTools: $('enableInTools')?.checked ?? false,
            exposeMcpToVsCode: $('exposeMcpToVsCode')?.checked ?? false,
            showActivityBarEntry: $('showActivityBarEntry')?.checked ?? true,
            showSecondarySidebarEntry: $('showSecondarySidebarEntry')?.checked ?? true,
            showStatusBarEntry: $('showStatusBarEntry')?.checked ?? true,
            openAiBaseUrl: $('openAiBaseUrl')?.value ?? '',
            aiCoreResourceGroup: $('aiCoreResourceGroup')?.value ?? '',
            aiCoreApiVersion: $('aiCoreApiVersion')?.value ?? '',
            openAiApiKey: $('openAiApiKey')?.value ?? '',
            aiCoreServiceKey: $('aiCoreServiceKey')?.value ?? '',
          },
        });
        return;
      }

      const clearOpenAiSecret = closestFromEventTarget(e.target, '#clearOpenAiSecret');
      if (clearOpenAiSecret) {
        vscode.postMessage({ type: 'clearAgentSecret', value: 'openAiApiKey' });
        return;
      }

      const clearSapAiSecret = closestFromEventTarget(e.target, '#clearSapAiSecret');
      if (clearSapAiSecret) {
        vscode.postMessage({ type: 'clearAgentSecret', value: 'aiCoreServiceKey' });
      }
    });

    document.addEventListener('input', (e) => {
      const search = closestFromEventTarget(e.target, '#search');
      if (search) {
        clearTimeout(qTimer);
        const v = search.value;
        qTimer = setTimeout(() => vscode.postMessage({ type: 'setQuery', query: v }), 150);
        return;
      }

      const rulesSearch = closestFromEventTarget(e.target, '#rulesSearch');
      if (rulesSearch) {
        vscode.postMessage({
          type: 'setRuleQuery',
          value: rulesSearch.value,
        });
        return;
      }
    });

    document.addEventListener('change', (e) => {
      const fixOnly = closestFromEventTarget(e.target, '#fixOnly');
      if (fixOnly) {
        vscode.postMessage({ type: 'setFixableOnly', value: fixOnly.checked });
        return;
      }

      const policy = closestFromEventTarget(e.target, '#policy');
      if (policy) {
        vscode.postMessage({ type: 'setPolicy', policy: policy.value || null });
        return;
      }

      const provider = closestFromEventTarget(e.target, '#provider');
      if (provider) {
        const openAiSection = $('openAiSection');
        const sapAiSection = $('sapAiSection');
        if (openAiSection) openAiSection.hidden = provider.value !== 'openai-compatible';
        if (sapAiSection) sapAiSection.hidden = provider.value !== 'sap-ai-core';
      }
    });

    vscode.postMessage({ type: 'ready' });
`;
}
