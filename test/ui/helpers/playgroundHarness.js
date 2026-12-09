const { requireDist } = require("../../unit/helpers/loadDist");
const { installVscodeStub } = require("../../unit/helpers/vscodeStub");

installVscodeStub();

const { renderPlaygroundHtml } = requireDist("client", "playground", "webviewHtml.js");

function injectVsCodeApiMock(html) {
  const scriptMatch = html.match(/<script nonce="([^"]+)">/);

  if (!scriptMatch) {
    throw new Error("Could not find nonce script tag in playground webview HTML.");
  }

  const [scriptTag, nonce] = scriptMatch;

  const bootstrap = `
<script nonce="${nonce}">
  window.__amvMessages = [];
  window.__amvState = undefined;

  window.acquireVsCodeApi = function () {
    return {
      postMessage: function (message) {
        window.__amvMessages.push(message);
      },
      getState: function () {
        return window.__amvState;
      },
      setState: function (state) {
        window.__amvState = state;
      }
    };
  };
</script>`;

  return html.replace(scriptTag, `${bootstrap}\n${scriptTag}`);
}

async function mountPlaygroundWebview(page) {
  const pageErrors = [];
  const consoleErrors = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });

  const html = injectVsCodeApiMock(
    renderPlaygroundHtml({
      cspSource: "vscode-resource:",
    }),
  );

  await page.setContent(html, { waitUntil: "domcontentloaded" });

  try {
    await page.waitForFunction(
      () => {
        return Array.isArray(window.__amvMessages) && window.__amvMessages.some((message) => message?.type === "ready");
      },
      undefined,
      { timeout: 3000 },
    );
  } catch (error) {
    const bodyText = await page
      .locator("body")
      .innerText()
      .catch(() => "");

    throw new Error(
      [
        "Playground webview did not send ready message.",
        "",
        `Page errors: ${pageErrors.length ? pageErrors.join(" | ") : "none"}`,
        `Console errors: ${consoleErrors.length ? consoleErrors.join(" | ") : "none"}`,
        `Body text: ${bodyText.slice(0, 1000)}`,
        "",
        String(error),
      ].join("\n"),
    );
  }

  return {
    async postState(state) {
      await page.evaluate((nextState) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "state",
              state: nextState,
            },
          }),
        );
      }, state);
    },

    async messages() {
      return page.evaluate(() => window.__amvMessages ?? []);
    },

    async clearMessages() {
      await page.evaluate(() => {
        window.__amvMessages = [];
      });
    },

    async lastMessageOfType(type) {
      return page.evaluate((messageType) => {
        const messages = window.__amvMessages ?? [];
        return [...messages].reverse().find((message) => message?.type === messageType) ?? null;
      }, type);
    },
  };
}

module.exports = {
  mountPlaygroundWebview,
};
