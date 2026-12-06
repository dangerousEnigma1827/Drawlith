import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: { baseURL, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: { command: "npm run dev", url: `${baseURL}/login`, reuseExistingServer: true, timeout: 120_000 },
});
