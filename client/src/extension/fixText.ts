export function buildReplacementPreservingQuotes(currentText: string, replacementText: string): string {
  if (!currentText || !replacementText) {
    return replacementText;
  }

  const first = currentText[0];
  const last = currentText[currentText.length - 1];
  const isWrappedInDoubleQuotes = first === '"' && last === '"';
  const isWrappedInSingleQuotes = first === "'" && last === "'";

  const replacementLooksQuoted =
    (replacementText.startsWith('"') && replacementText.endsWith('"')) ||
    (replacementText.startsWith("'") && replacementText.endsWith("'"));

  if (replacementLooksQuoted) {
    return replacementText;
  }

  if (isWrappedInDoubleQuotes) {
    return JSON.stringify(replacementText);
  }

  if (isWrappedInSingleQuotes) {
    return `'${replacementText.replace(/'/g, "''")}'`;
  }

  return replacementText;
}
