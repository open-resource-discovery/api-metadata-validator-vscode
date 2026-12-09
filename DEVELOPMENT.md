# Development

This guide covers everything needed to build, test, and release the **API Metadata Validator** VS Code extension locally.

## Prerequisites

- [Node.js](https://nodejs.org/) ≥ 24
- npm ≥ 10 (bundled with Node.js 22+)
- [Visual Studio Code](https://code.visualstudio.com/) (latest stable)

## Installation

```bash
npm ci
```

> `--ignore-scripts` is enforced by `.npmrc`. All required project tasks run explicitly (see below).

## Build

```bash
npm run build
```

Compiles TypeScript for all three packages (`client`, `server`, `shared`) using project references.

To watch for changes during development:

```bash
npm run watch
```

### Extension Development Host

Open the repository in VS Code and press **F5** to launch an Extension Development Host with the compiled extension loaded.

## Lint and Format

```bash
npm run eslint:ci      # ESLint (check only)
npm run prettier:ci    # Prettier (check only)
npm run format:check   # Both
```

To auto-fix:

```bash
npm run format         # Prettier + ESLint fix
```

## Tests

### Unit tests

```bash
npm run test:unit:run
```

### Unit tests with coverage check

```bash
npm run test:coverage:check:run
```

### Extension Host integration tests

Requires a display. On Linux use `xvfb-run`:

```bash
xvfb-run -a npm run test:integration:run
```

On macOS / Windows:

```bash
npm run test:integration:run
```

> If the worktree path is too long for the macOS Unix socket limit (103 chars), check out the commit into a short path such as `/tmp/amv-it` and run the tests there.

### Playwright UI tests

```bash
npm run test:ui:install   # Install Chromium (once)
npm run test:ui:run
```

## VSIX Packaging

```bash
npm run package:vsix
```

Produces `extension.vsix` (~6 MB) including all production runtime dependencies. Use this file when installing the extension manually or for release.

> `vsce package --no-dependencies` is **not** correct for this extension — it produces an incomplete 262 KB package that fails to activate. The `package:vsix` script is the only supported packaging command.

---

## Release Prerequisites

This section lists the one-time setup required before the release workflow can run successfully. The workflow itself is fully automated once these are in place.

### VS Code Marketplace Publishing

The release workflow publishes via Azure OIDC — no PAT or long-lived credential is required.

#### Publisher

`open-resource-discovery` on the [VS Code Marketplace](https://marketplace.visualstudio.com/).
Confirm that the publisher is registered and that the extension ID
`open-resource-discovery.api-metadata-validator-vscode` is available (not claimed by another extension).

The `open-resource-discovery` publisher account is shared with the ORD Editor extension.
A **separate app registration** is required for this extension — do not reuse the ORD Editor's service principal or client ID.

#### GitHub Environment: `vscode-marketplace`

Create a GitHub Actions environment named `vscode-marketplace` in the target repository
(`open-resource-discovery/api-metadata-validator-vscode`).

Configure the following **environment variables** (non-secret — these are Azure AD identifiers, not credentials):

| Variable                | Description                                                         |
| ----------------------- | ------------------------------------------------------------------- |
| `AZURE_CLIENT_ID`       | App registration client ID for the AMV publishing service principal |
| `AZURE_TENANT_ID`       | Azure AD tenant ID                                                  |
| `AZURE_SUBSCRIPTION_ID` | Azure subscription ID                                               |

#### OIDC Federated Credential

On the app registration, add an OIDC federated identity credential with:

- **Issuer:** `https://token.actions.githubusercontent.com`
- **Subject:** `repo:open-resource-discovery@OWNER_ID/api-metadata-validator-vscode@REPO_ID:environment:vscode-marketplace`

  > **Note:** `OWNER_ID` and `REPO_ID` are the numeric GitHub IDs of the owner and repository.
  > Replace these placeholders with the actual IDs after the public repository is created.
  > Retrieve them via the GitHub API:
  >
  > ```bash
  > gh api repos/open-resource-discovery/api-metadata-validator-vscode --jq '.id,.owner.id'
  > ```

- **Audience:** `api://AzureADTokenExchange`

The service principal must hold the **Marketplace Publisher** role on the `open-resource-discovery` VS Code Marketplace publisher account.

### Open VSX Registry

#### GitHub Environment: `open-vsx`

Create a GitHub Actions environment named `open-vsx` in the target repository.

Configure the following **secret**:

| Secret     | Description                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- |
| `OVSX_PAT` | Personal access token for the [Open VSX Registry](https://open-vsx.org/). No OIDC equivalent is available for Open VSX. |

### GitHub Release

The `githubRelease` workflow job requires `contents: write` on the repository. This permission is scoped to that job only (see `release.yml` job-level `permissions`). No additional secrets or variables are needed — `GITHUB_TOKEN` is used automatically by `softprops/action-gh-release`.

---

## First Release Checklist

Before triggering the first release:

- [ ] `@sap/api-metadata-validator` is published on the public npm registry
- [ ] `package-lock.json` has been regenerated against public npm (`npm install --package-lock-only`)
- [ ] All CI gates pass on `main`
- [ ] `package.json` `version` is set to the intended release version (not `0.0.1`)
- [ ] `CHANGELOG.md` entry exists for the release version
- [ ] `vscode-marketplace` environment exists with `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`
- [ ] `open-vsx` environment exists with `OVSX_PAT`
- [ ] OIDC federated credential is configured on the AMV app registration (subject uses immutable format with numeric `OWNER_ID` and `REPO_ID`; confirm after public repo is created)
