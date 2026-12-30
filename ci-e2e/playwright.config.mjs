import fs from "node:fs";
import { defineConfig } from "@playwright/test";

const sysChrome = !process.env.CI && fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined;

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4173/vienna-radar-blood/",
    headless: true,
    viewport: { width: 1280, height: 840 },
    ...(sysChrome ? { launchOptions: { executablePath: sysChrome } } : {}),
  },
  webServer: {
    command: "node server.mjs",
    url: "http://127.0.0.1:4173/vienna-radar-blood/",
    reuseExistingServer: !process.env.CI,
    timeout: 10_000,
  },
});
