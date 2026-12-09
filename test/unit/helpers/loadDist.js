const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..", "..", "..");

function requireDist(...segments) {
  const candidates = [
    path.join(repoRoot, "dist", ...segments),
    path.join(repoRoot, "dist", segments[0], "src", ...segments.slice(1)),
  ];

  const file = candidates.find((candidate) => fs.existsSync(candidate));

  if (!file) {
    throw new Error(`Built module not found. Tried:\n${candidates.join("\n")}`);
  }

  return require(file);
}

module.exports = {
  repoRoot,
  requireDist,
};
