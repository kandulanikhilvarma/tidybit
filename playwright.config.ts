import { defineConfig } from '@playwright/test';

export default defineConfig({
  testMatch: 'tests/**/*.spec.ts',
  outputDir: 'test-results',
  // One at a time: two 3D pages at once slow each other down and spoil the timing.
  workers: 1,
  // Some tests load the page twice, which takes most of 30 seconds while another program keeps the processor busy.
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome',
    viewport: { width: 1440, height: 810 },
    launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'pnpm preview', url: 'http://localhost:4173', reuseExistingServer: true },
});
