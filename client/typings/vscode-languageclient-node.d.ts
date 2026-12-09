// Compatibility shim for vscode-languageclient/node subpath export.
// vscode-languageclient v11 uses package.json exports maps (requires node16/bundler
// moduleResolution) but this project targets "module": "commonjs" which uses classic
// "node" resolution. This shim, mapped via tsconfig "paths", resolves the entry point.
export {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  TransportKind,
} from "../../node_modules/vscode-languageclient/lib/node/main";
