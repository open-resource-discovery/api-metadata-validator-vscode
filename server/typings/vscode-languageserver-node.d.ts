// Compatibility shim for vscode-languageserver/node subpath export.
// vscode-languageserver v11 uses exports maps. This shim, mapped via tsconfig "paths",
// re-exports from the actual declaration files using direct file paths.
// All transitive subpath imports (vscode-languageserver-protocol, vscode-jsonrpc) are
// also mapped in tsconfig "paths"; skipLibCheck: true handles any remaining errors
// inside library .d.ts files.
export * from "../../node_modules/vscode-languageserver/lib/node/main";
export * from "../../node_modules/vscode-languageserver/lib/common/api";
