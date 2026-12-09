import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // Tests share no state (each signs in its own users), but parallel runs starve on a 16 GB machine
  // that also hosts local Supabase: at 4 workers free memory fell to ~200 MB and pages timed out,
  // and 2 workers still timed out in 2 of 3 full runs. Serial is the reliable setting.
  workers: 1,
  retries: 0,
  use: { baseURL, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: { command: "npm run dev", url: `${baseURL}/login`, reuseExistingServer: true, timeout: 120_000 },
});
