type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null;
}

export function getField(obj: unknown, key: string): unknown {
  if (!isRecord(obj)) return undefined;
  return obj[key];
}

export function withDefaultExport(mod: unknown): unknown {
  if (isRecord(mod) && "default" in mod) {
    return mod.default;
  }
  return mod;
}

export function toScalarString(value: unknown, fallback: string): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return fallback;
}

export function toOptionalScalarString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

export function normalizeFindingPath(value: unknown): Array<string | number> | undefined {
  if (!Array.isArray(value)) return undefined;

  const normalized = value.filter((entry): entry is string | number => {
    return typeof entry === "string" || typeof entry === "number";
  });

  return normalized.length > 0 ? normalized : undefined;
}

export function asNum(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
