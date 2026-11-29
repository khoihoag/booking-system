import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './test/e2e/browser',
  use: { baseURL: 'http://127.0.0.1:5173', ...devices['Desktop Chrome'] },
  webServer: [
    { command: "bash -lc 'set -a; . backend/.env.test; export NODE_ENV=test; set +a; npm start --prefix backend'", url: 'http://127.0.0.1:3000/api/pitch', reuseExistingServer: true, timeout: 120000 },
    { command: 'npm run dev --prefix frontend -- --host 127.0.0.1', url: 'http://127.0.0.1:5173', reuseExistingServer: true, timeout: 120000 },
  ],
});
