# CHANGELOG

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

## [0.0.2]

### Changed

- Updated MCP, API Metadata Validator, validation, packaging, and test-tooling dependencies and pinned patched transitive versions for the reported security advisories.
- Migrated vscode-languageclient and vscode-languageserver to version 11 while retaining the existing VS Code minimum; development tooling requires Node.js 24 or later.
- Added TypeScript compatibility shims for the version 11 exports maps and corrected the LogOutputChannel creation options.
- Added Renovate dependency grouping and GHES-compatible artifact version limits.
- Publishes one verified VSIX to VS Code Marketplace and GitHub Releases. Marketplace authentication uses Azure OIDC.

### Added

- Initial release of API Metadata Validator for VS Code.
- Classic editor validation for supported API metadata documents.
- Results and Rules views for validation findings and ruleset context.
- Diagnostics and quick fixes for suggestion-based findings.
- Native VS Code tool `validate_api_metadata`.
- Local MCP server integration for external agent workflows.
- Agent settings for optional AI-powered validation rules.
- CI, unit tests, integration tests, coverage reporting, and VSIX packaging setup.
- Playwright Webview UI test harness with Results, Rules, and Agent Settings coverage.
- AMV view in Activity Bar and Secondary Sidebar with user-controlled visibility settings.
