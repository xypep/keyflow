import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { version } from './package.json'

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Tauri waits for this address, see src-tauri/tauri.conf.json
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/target/**'] } },
  clearScreen: false,
  build: { target: 'chrome120' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
})
