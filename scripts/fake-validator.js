#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

function findTargetFile(argv) {
  const args = argv.slice(2);

  for (const arg of [...args].reverse()) {
    const resolved = path.resolve(arg);

    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile() && !resolved.endsWith("fake-validator.js")) {
      return resolved;
    }
  }

  return undefined;
}

const filePath = findTargetFile(process.argv);
let content = "";

if (filePath) {
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch {
    content = "";
  }
}

const messages = [];

if (content.includes("triggerError")) {
  messages.push({
    code: "test-rule",
    message: "Test error from fake validator",
    severity: "error",
    range: {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 5 },
    },
  });
}

if (content.includes("triggerSuggestion") && !content.includes('description: "Better description"')) {
  messages.push({
    code: "test-suggestion-rule",
    message: "Test suggestion from fake validator",
    severity: "error",
    range: {
      start: { line: 4, character: 15 },
      end: { line: 4, character: 32 },
    },
    suggestion: {
      title: "Accept suggestion",
      replacementText: "Better description",
      range: {
        start: { line: 4, character: 15 },
        end: { line: 4, character: 32 },
      },
    },
  });
}

console.log(
  JSON.stringify(
    [
      {
        filePath: filePath || process.cwd(),
        messages,
      },
    ],
    null,
    2,
  ),
);
