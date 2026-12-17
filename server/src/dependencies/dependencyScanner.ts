import * as path from "path";

export interface DependencyScanResult {
  /** absolute fs paths */
  deps: string[];
}

function stripFragment(ref: string): string {
  const idx = ref.indexOf("#");
  return idx >= 0 ? ref.slice(0, idx) : ref;
}

function isRemoteRef(ref: string): boolean {
  const s = ref.toLowerCase();
  return s.startsWith("http://") || s.startsWith("https://");
}

/**
 * Best-effort dependency tracking.
 * We scan for `$ref:` (YAML) and `"$ref": "..."` (JSON).
 * This will NOT resolve nested refs; it's just good enough to trigger revalidation.
 */
export function scanRefDependencies(text: string, rootFsPath: string): DependencyScanResult {
  const deps = new Set<string>();
  const rootDir = path.dirname(rootFsPath);

  // YAML: $ref: "..." or $ref: '...'
  const yamlRef = /^\s*\$ref\s*:\s*(['"]?)([^'"\n]+)\1\s*$/gim;
  // JSON: "$ref": "..."
  const jsonRef = /"\$ref"\s*:\s*"([^"\n]+)"/gim;

  const addRef = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("#")) return;
    if (isRemoteRef(trimmed)) return;

    const withoutFrag = stripFragment(trimmed);
    if (!withoutFrag) return;

    // file:// URI style
    if (withoutFrag.startsWith("file://")) {
      try {
        // basic decode - URI parsing is handled elsewhere in server.ts
        const p = withoutFrag.replace("file://", "");
        if (p) deps.add(p);
      } catch {
        // ignore
      }
      return;
    }

    // relative or absolute path
    const abs = path.isAbsolute(withoutFrag) ? withoutFrag : path.resolve(rootDir, withoutFrag);
    deps.add(abs);
  };

  let m: RegExpExecArray | null;
  while ((m = yamlRef.exec(text)) !== null) addRef(m[2]);
  while ((m = jsonRef.exec(text)) !== null) addRef(m[1]);

  return { deps: [...deps] };
}
