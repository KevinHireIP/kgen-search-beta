import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      // Per-package thresholds — CTX-11
      // Vitest root config sets a safe floor; per-package vitest configs
      // override upward via their own coverage.thresholds.
      // Root floor must not exceed the lowest package requirement (react: 70).
      thresholds: {
        lines: 70,
        // Per-package overrides are declared in each package's vitest.config.ts
        // core: >90  keyword: >85  scan: >85  agent: >75  adapters/*: >80  react: >70
      },
    },
  },
})
