import * as path from "path";
import { URI } from "vscode-uri";

export type WorkspaceFolderLike = {
  uri: string;
  name: string;
};

function isSubPath(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export function findWorkspaceRoot(
  workspaceFolders: WorkspaceFolderLike[],
  fsPath: string | undefined,
): string | undefined {
  if (!fsPath) return undefined;

  const roots = workspaceFolders.map((f) => URI.parse(f.uri).fsPath).filter(Boolean);
  const containing = roots.filter((r) => isSubPath(r, fsPath));

  if (containing.length > 0) {
    containing.sort((a, b) => b.length - a.length);
    return containing[0];
  }

  return roots[0];
}

export function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

function languageIdFromPath(fsPath: string): string {
  const ext = path.extname(fsPath).toLowerCase();

  if (ext === ".yaml" || ext === ".yml") return "yaml";
  if (ext === ".json") return "json";
  if (ext === ".jsonc") return "jsonc";

  if (ext === ".graphql" || ext === ".gql" || ext === ".graphqls") return "graphql";

  if (ext === ".edmx" || ext === ".xml") return "xml";

  return "plaintext";
}

export function effectiveLanguageId(languageId: string, fsPath: string | undefined): string {
  const lid = String(languageId ?? "").toLowerCase();

  if (lid && lid !== "plaintext") return lid;

  return fsPath ? languageIdFromPath(fsPath) : lid || "plaintext";
}
