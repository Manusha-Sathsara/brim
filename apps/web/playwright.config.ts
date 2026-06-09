import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: "http://127.0.0.1:13000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.CI ? undefined : "chrome",
      },
    },
  ],
  webServer: [
    {
      command:
        'cmd /c "set PYTHONPATH=..\\..\\services\\control-plane;..\\..\\services\\proxy-gateway;..\\..\\services\\worker-cron;..\\..\\services\\shared&& set APP_ENV=local&& set DEV_AUTH_ENABLED=true&& set BRIM_DEV_EPHEMERAL_KEK=true&& set BRIM_DATABASE_URL=postgresql+asyncpg://brim_app:brim_app_password@localhost:5433/brim&& set BRIM_REDIS_URL=redis://localhost:6379/0&& set BRIM_MONGO_URL=mongodb://localhost:27018&& ..\\..\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001"',
      url: "http://127.0.0.1:8001/health/live",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: "npx next dev -H 127.0.0.1 -p 13000",
      url: "http://127.0.0.1:13000",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        BRIM_CONTROL_PLANE_URL: "http://127.0.0.1:8001",
      },
    },
  ],
});
