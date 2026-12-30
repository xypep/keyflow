import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts, whose Electron plugins would start the app
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'electron/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
  },
})
