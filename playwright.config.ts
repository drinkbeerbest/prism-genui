import { defineConfig, devices } from "@playwright/test";
import { providerBase } from "./tests/fixtures/ollama";

const external = process.env.PRISM_TEST_URL;
const baseURL = external ?? "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/fixtures/ollama.ts",
  workers: 2,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    colorScheme: "light",
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.PRISM_BROWSER_EXECUTABLE },
  },
  webServer: external ? undefined : {
    command: "npm run start -- --hostname 127.0.0.1 --port 3100",
    env: { PRISM_OLLAMA_URL: providerBase, NEXT_TELEMETRY_DISABLED: "1" },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
