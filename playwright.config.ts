import { defineConfig } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL?.trim();

if (!baseURL) {
  throw new Error("E2E_BASE_URL é obrigatória. Defina explicitamente a URL autorizada antes de executar E2E.");
}

const parsedBaseURL = new URL(baseURL);
if (parsedBaseURL.protocol !== "https:" && parsedBaseURL.protocol !== "http:") {
  throw new Error("E2E_BASE_URL deve usar HTTP ou HTTPS.");
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  outputDir: "test-results",
  use: {
    baseURL,
    browserName: "chromium",
    headless: true,
    screenshot: "only-on-failure",
    trace: "off",
    video: "off",
    serviceWorkers: "block",
  },
});
