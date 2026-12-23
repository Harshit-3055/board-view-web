import { defineConfig, devices } from "@playwright/test";

const camera = "tests/fixtures/camera.mjpeg";

export default defineConfig({
  testDir: "tests/browser",
  timeout: 60_000,
  retries: 0,
  workers: 3,
  reporter: "list",
  // The offline worker would let AI requests slip past the fake answers.
  use: { baseURL: "http://localhost:3100", serviceWorkers: "block", contextOptions: { reducedMotion: "reduce" }, trace: "retain-on-failure" },
  // Without a key, nothing can reach the real Gemini either.
  webServer: { command: "GEMINI_API_KEY= npx next start -p 3100", url: "http://localhost:3100", reuseExistingServer: true },
  projects: [
    { name: "chrome", use: { ...devices["Desktop Chrome"], channel: "chromium", permissions: ["camera", "clipboard-read", "clipboard-write"], launchOptions: { args: ["--enable-unsafe-webgpu", "--enable-gpu", "--use-angle=metal", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${camera}`] } } },
    // Safari's engine, at the size of an iPhone. It has no simulated camera, so it scans photos.
    { name: "iphone", use: { ...devices["iPhone 15"] }, grepInvert: /@camera|@clipboard|@usb/ },
  ],
});
