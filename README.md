[![REUSE status](https://api.reuse.software/badge/github.com/open-resource-discovery/api-metadata-validator-vscode)](https://api.reuse.software/info/github.com/open-resource-discovery/api-metadata-validator-vscode)
[![CI](https://github.com/open-resource-discovery/api-metadata-validator-vscode/actions/workflows/ci.yml/badge.svg)](https://github.com/open-resource-discovery/api-metadata-validator-vscode/actions/workflows/ci.yml)

# VSCode Plugin for API Metadata Validator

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
- `@sap/api-metadata-validator` installed in the workspace

## Setup

Install the extension from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=open-resource-discovery.api-metadata-validator-vscode).

The extension does not bundle the validator. Install it as a development dependency in your project using a registry that provides the package:

```bash
npm install --save-dev @sap/api-metadata-validator
```

The extension uses whichever npm registry is configured in your project's `.npmrc` or your npm user config.

## Usage

Open a supported API metadata document in VS Code.

The extension validates supported files locally and shows:

- diagnostics in the editor
- findings in the Results view
- ruleset information in the Rules view
- quick fixes when suggestions are available

The API Metadata Validator package API remains the validation source of truth.

## Development

```bash
npm ci
npm run build
npm run test:unit:run
npm run package:vsix
```

Press **F5** in VS Code to launch an Extension Development Host with the extension loaded.

## Project structure

- `client/` — VS Code extension host, commands, playground UI, and native tool integration
- `server/` — language server, validation flow, diagnostics publishing, and MCP server
- `shared/` — shared contracts and document support types
- `examples/` — sample valid and invalid documents

## Security

Please see [SECURITY.md](SECURITY.md).

## Contributing

Please see [CONTRIBUTING.md](CONTRIBUTING.md).

## Dependency installation

Install dependencies from the committed lockfile with `npm ci`.
Dependency lifecycle scripts are disabled; repository build and development commands invoke their required steps explicitly.

## License

Copyright 2026 SAP SE or an SAP affiliate company and Open Resource Discovery contributors.

This project is licensed under the [Apache License 2.0](LICENSE). See the [REUSE report](https://api.reuse.software/info/github.com/open-resource-discovery/api-metadata-validator-vscode) for copyright and licensing information, including third-party components.
