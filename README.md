[![REUSE status](https://api.reuse.software/badge/github.com/open-resource-discovery/api-metadata-validator-vscode)](https://api.reuse.software/info/github.com/open-resource-discovery/api-metadata-validator-vscode)
[![CI](https://github.com/open-resource-discovery/api-metadata-validator-vscode/actions/workflows/ci.yml/badge.svg)](https://github.com/open-resource-discovery/api-metadata-validator-vscode/actions/workflows/ci.yml)

# API Metadata Validator for VS Code

Validate API metadata documents directly in VS Code.

The extension supports classic editor validation and diagnostics for documents such as:

- OpenAPI
- AsyncAPI
- ORD documents and ORD config
- GraphQL
- EDMX
- CSN interop
- A2A agent cards
- MCP server cards

It also includes:

- quick fixes for suggestion-based findings
- ruleset inspection in the playground/results views
- optional agent and MCP integrations for validation workflows

## Requirements

- VS Code `1.106.0` or newer
- Node.js `24` or later and npm `11` or later for local development
- `@sap/api-metadata-validator` available in the workspace or globally

> **Note:** `@sap/api-metadata-validator` is not yet published to the public npm registry.
> Until it is, this extension requires the package to be available in your workspace through
> other means. See [DEVELOPMENT.md](DEVELOPMENT.md) for the first-release checklist.

Recommended workspace setup (once the package is publicly available):

```bash
npm install --save-dev @sap/api-metadata-validator
```

## Usage

Open a supported API metadata document in VS Code.

The extension validates supported files locally and shows:

- diagnostics in the editor
- findings in the Results view
- ruleset information in the Rules view
- quick fixes when suggestions are available

The API Metadata Validator package API remains the validation source of truth.

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md) for build instructions, test commands, and the release checklist.

## Project structure

- `client/` — VS Code extension host, commands, playground UI, and native tool integration
- `server/` — language server, validation flow, diagnostics publishing, and MCP server
- `shared/` — shared contracts and document support types
- `examples/` — sample valid and invalid documents

## Open source hygiene

This repository uses Apache-2.0 and REUSE.

## Security

Please see [SECURITY.md](SECURITY.md).

## Contributing

Please see [CONTRIBUTING.md](CONTRIBUTING.md).

## Dependency installation

Install dependencies from the committed lockfile with `npm ci`.
Dependency lifecycle scripts are disabled; repository build and development commands invoke their required steps explicitly.
