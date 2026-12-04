import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const windowsChrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const executablePath =
  process.env.CLAIMPILOT_CHROME_PATH ||
  (existsSync(windowsChrome) ? windowsChrome : undefined);
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 2,
  timeout: 75000,
  expect: { timeout: 9000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4178",
    viewport: { width: 1440, height: 1024 },
    headless: true,
    launchOptions: { executablePath },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "npm run preview -- --port 4178 --strictPort",
      url: "http://127.0.0.1:4178",
      reuseExistingServer: false,
    },
    {
      command: "npm run dev -- --port 4179 --strictPort",
      url: "http://127.0.0.1:4179",
      reuseExistingServer: false,
    },
  ],
});
