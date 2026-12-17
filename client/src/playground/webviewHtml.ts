import * as vscode from "vscode";
import { renderAgentSettingsPage } from "../agent/settings/settingsPanel";
import { renderPlaygroundClientScript } from "./webviewScript";
import { PLAYGROUND_WEBVIEW_STYLES } from "./webviewStyles";

function nonce() {
  return Math.random().toString(36).slice(2);
}

export function renderPlaygroundHtml(webview: vscode.Webview): string {
  const n = nonce();
  const renderAgentSettingsPageRuntime = renderAgentSettingsPage.toString();
  const clientScript = renderPlaygroundClientScript(renderAgentSettingsPageRuntime);

  return String.raw`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy"
        content="default-src 'none';
                 img-src ${webview.cspSource} https: data:;
                 style-src ${webview.cspSource} 'unsafe-inline';
                 script-src 'nonce-${n}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>${PLAYGROUND_WEBVIEW_STYLES}  </style>
</head>
<body>
  <div id="app"></div>

  <script nonce="${n}">${clientScript}  </script>
</body>
</html>`;
}
