/** Stable, versioned policy identity. Slashes and file extensions are excluded. */
export function isNamedRuleset(value: string): boolean {
  return /^[a-z][a-z0-9.-]*:[a-z][a-z0-9.-]*:v[1-9][0-9]*$/.test(value);
}

export function normalizeNamedRulesetValue(value: string | null | undefined): string {
  const raw = String(value ?? "").trim();
  const name = raw.replace(/\\/g, "/").split("/").pop() ?? "";
  return isNamedRuleset(name) ? name : raw;
}
