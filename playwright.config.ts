import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.e2e.ts',
  use: { baseURL: 'http://localhost:4173/network-map/' },
  webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4173/network-map/', reuseExistingServer: false },
  projects: [
    { name: 'mac', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'iphone', use: devices['iPhone 15'] },
    { name: 'ipad', use: devices['iPad (gen 7)'] },
  ],
})
