import * as fs from "fs";
import * as path from "path";
import which from "which";
import { ResolvedValidator } from "../../../shared/src/types";

function withWinExt(cmd: string) {
  return process.platform === "win32" ? `${cmd}.cmd` : cmd;
}

export async function resolveValidator(opts: {
  workspaceRoot?: string;
  preferWorkspace: boolean;
  overrideCommand?: string | null;
  candidates: string[];
}): Promise<ResolvedValidator | null> {
  const { workspaceRoot, preferWorkspace, overrideCommand, candidates } = opts;

  if (overrideCommand) {
    return { kind: "override", commandPath: overrideCommand };
  }

  const tryWorkspace = async (): Promise<ResolvedValidator | null> => {
    if (!workspaceRoot) return null;
    for (const c of candidates) {
      const localBin = path.join(workspaceRoot, "node_modules", ".bin", withWinExt(c));
      if (fs.existsSync(localBin)) {
        return { kind: "workspace", commandPath: localBin };
      }
    }
    return null;
  };

  const tryGlobal = async (): Promise<ResolvedValidator | null> => {
    for (const c of candidates) {
      try {
        const resolved = await which(withWinExt(c));
        return { kind: "global", commandPath: resolved };
      } catch {
        // keep trying
      }
    }
    return null;
  };

  // ESLint-style: workspace first, then global.
  if (preferWorkspace) {
    return (await tryWorkspace()) ?? (await tryGlobal());
  }
  return (await tryGlobal()) ?? (await tryWorkspace());
}
