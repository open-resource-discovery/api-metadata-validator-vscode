import * as path from "path";
import { URI } from "vscode-uri";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface McpRootInfo {
  uri: string;
  name?: string;
  fsPath?: string;
}

function toFsPath(rootUri: string): string | undefined {
  try {
    const parsed = URI.parse(rootUri);
    if (parsed.scheme !== "file") return undefined;
    return parsed.fsPath;
  } catch {
    return undefined;
  }
}

function normalizePath(value: string): string {
  const normalized = path.normalize(value);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export async function listClientRoots(server: McpServer): Promise<McpRootInfo[]> {
  try {
    const lowLevel = (server as unknown as { server?: { request?: (req: unknown) => Promise<unknown> } }).server;
    if (!lowLevel?.request) {
      return [];
    }

    const result = (await lowLevel.request({
      method: "roots/list",
      params: {},
    })) as { roots?: Array<{ uri: string; name?: string }> } | undefined;

    const roots = Array.isArray(result?.roots) ? result.roots : [];

    return roots.map((root) => ({
      uri: root.uri,
      name: root.name,
      fsPath: toFsPath(root.uri),
    }));
  } catch {
    return [];
  }
}

export function chooseBestRoot(params: {
  roots: McpRootInfo[];
  requestedFilePath?: string;
  envWorkspaceRoot?: string;
}): string | undefined {
  const requestedFilePath = params.requestedFilePath ? normalizePath(params.requestedFilePath) : undefined;
  const envWorkspaceRoot = params.envWorkspaceRoot ? normalizePath(params.envWorkspaceRoot) : undefined;

  const fileRoots = params.roots
    .map((root) => root.fsPath)
    .filter((value): value is string => !!value)
    .map((value) => normalizePath(value));

  if (requestedFilePath) {
    const containingRoots = fileRoots
      .filter((rootPath) => requestedFilePath.startsWith(rootPath))
      .sort((a, b) => b.length - a.length);

    if (containingRoots.length > 0) {
      return containingRoots[0];
    }
  }

  if (envWorkspaceRoot) {
    const matchingEnvRoot = fileRoots.find((rootPath) => rootPath === envWorkspaceRoot);
    if (matchingEnvRoot) {
      return matchingEnvRoot;
    }
  }

  if (fileRoots.length > 0) {
    return fileRoots[0];
  }

  return envWorkspaceRoot;
}

export function serializeRoots(roots: McpRootInfo[]) {
  return roots.map((root) => ({
    uri: root.uri,
    name: root.name ?? null,
    fsPath: root.fsPath ?? null,
  }));
}
