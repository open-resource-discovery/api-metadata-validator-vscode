import * as path from "path";
import * as vscode from "vscode";
import { LanguageClient, LanguageClientOptions, ServerOptions, TransportKind } from "vscode-languageclient/node";

import { PRODUCT_NAME } from "./constants";

export function createAmvLanguageClient(
  context: vscode.ExtensionContext,
  output: vscode.LogOutputChannel,
): LanguageClient {
  const serverModule = context.asAbsolutePath(path.join("dist", "server", "server.js"));

  const serverOptions: ServerOptions = {
    run: { module: serverModule, transport: TransportKind.ipc },
    debug: {
      module: serverModule,
      transport: TransportKind.ipc,
      options: { execArgv: ["--nolazy", "--inspect=6009"] },
    },
  };

  const clientOptions: LanguageClientOptions = {
    documentSelector: [
      { scheme: "file", language: "yaml" },
      { scheme: "file", language: "json" },
      { scheme: "file", language: "jsonc" },
      { scheme: "file", pattern: "**/*.{graphql,gql,graphqls}" },
      { scheme: "file", pattern: "**/*.edmx" },
    ],
    synchronize: {
      configurationSection: "amv",
      fileEvents: vscode.workspace.createFileSystemWatcher("**/*.{yaml,yml,json,jsonc,graphql,gql,graphqls,edmx}"),
    },
    outputChannel: output,
  };

  return new LanguageClient("amvLanguageServer", PRODUCT_NAME, serverOptions, clientOptions);
}
