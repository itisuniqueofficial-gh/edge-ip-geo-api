import { defineConfig } from 'vitest/config';
import { cloudflareTest } from '@cloudflare/vitest-pool-workers';

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.toml' } })],
  test: {
    include: ['test/**/*.test.js'],
    coverage: {
      provider: 'istanbul',
      include: ['src/**/*.js'],
      reporter: ['text', 'lcov'],
      thresholds: { statements: 90, branches: 80, functions: 90, lines: 90 }
    }
  }
});
