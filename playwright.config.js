const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./test/ui",
  timeout: 10000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ["list"],
    [
      "html",
      {
        outputFolder: "playwright-report",
        open: "never",
      },
    ],
  ],
  use: {
    browserName: "chromium",
    headless: true,
    viewport: {
      width: 1000,
      height: 800,
    },
  },
  outputDir: "test-results/playwright",
});
