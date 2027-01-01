import { defineConfig } from 'vitest/config'
import { version } from './package.json'

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  test: {
    environment: 'jsdom',
    include: ["src/**/*.test.ts"],
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
  },
})
