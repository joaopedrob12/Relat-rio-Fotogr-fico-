import { defineConfig } from '@playwright/test'
// Antes: supabase local no ar e "npm run build". O teste usa o aplicativo de produção, com Service Worker.
export default defineConfig({
  testDir: 'tests', testMatch: '*.spec.mjs', timeout: 90_000, workers: 1, outputDir: 'test-results',
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 390, height: 844 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
  webServer: { command: 'npx vite preview --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: true },
})
