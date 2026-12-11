import { defineConfig, devices } from "@playwright/test";

const external = process.env.PRISM_TEST_URL;
const baseURL = external ?? "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/e2e",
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
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
