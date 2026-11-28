/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// The app's version comes from package.json (shown in the tool bubble).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Listen on the LAN so an iPad on the same Wi-Fi can open the dev server.
  server: { host: true },
  // Vitest's file cache keeps the file list of import.meta.glob from an earlier run, so src/i18n.test.ts would miss new texts.
  test: { fsModuleCache: false, exclude: ['**/node_modules/**', 'server/**'] },
})
