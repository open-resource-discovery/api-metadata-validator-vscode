const MAX_TEXT_PREVIEW_CHARS = 12000;
const MAX_FINDINGS_IN_OUTPUT = 50;
const MAX_HISTORY_ENTRIES_IN_RESOURCE = 10;

export function truncateText(
  value: string,
  maxChars = MAX_TEXT_PREVIEW_CHARS,
): {
  text: string;
  truncated: boolean;
  originalLength: number;
} {
  const originalLength = value.length;

  if (originalLength <= maxChars) {
    return {
      text: value,
      truncated: false,
      originalLength,
    };
  }

  return {
    text: `${value.slice(0, maxChars)}\n\n… [truncated ${originalLength - maxChars} chars]`,
    truncated: true,
    originalLength,
  };
}

export function capArray<T>(
  items: T[],
  maxItems: number,
): {
  items: T[];
  truncated: boolean;
  originalCount: number;
} {
  const originalCount = items.length;

  if (originalCount <= maxItems) {
    return {
      items,
      truncated: false,
      originalCount,
    };
  }

  return {
    items: items.slice(0, maxItems),
    truncated: true,
    originalCount,
  };
}

export function summarizePayloadLimits() {
  return {
    maxTextPreviewChars: MAX_TEXT_PREVIEW_CHARS,
    maxFindingsInOutput: MAX_FINDINGS_IN_OUTPUT,
    maxHistoryEntriesInResource: MAX_HISTORY_ENTRIES_IN_RESOURCE,
  };
}

export { MAX_TEXT_PREVIEW_CHARS, MAX_FINDINGS_IN_OUTPUT, MAX_HISTORY_ENTRIES_IN_RESOURCE };
