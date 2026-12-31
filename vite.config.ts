import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Gera dist/sw.js com a lista de TODOS os arquivos do app, para ele abrir sem internet.
function serviceWorker(): Plugin {
  return {
    name: 'service-worker', apply: 'build',
    closeBundle() {
      const raiz = 'dist'
      const arquivos = readdirSync(raiz, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => join(f.parentPath, f.name).slice(raiz.length + 1).replaceAll('\\', '/')).sort()
      const hash = createHash('sha256')
      const modelo = readFileSync('src/sw.js', 'utf8')
      hash.update(modelo)
      for (const f of arquivos) hash.update(f).update(readFileSync(join(raiz, f)))
      writeFileSync(join(raiz, 'sw.js'), modelo
        .replace('__VERSAO__', hash.digest('hex').slice(0, 12))
        .replace('__ARQUIVOS__', JSON.stringify(arquivos)))
    },
  }
}

// Política de segurança de conteúdo: o app só conversa com ele mesmo e com o seu Supabase.
function csp(url: string): Plugin {
  return {
    name: 'csp', apply: 'build',
    transformIndexHtml: () => [{
      tag: 'meta', injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: `default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: ${url} ${url.replace(/^http/, 'ws')}; object-src 'none'; base-uri 'none'; form-action 'self'`,
      },
    }],
  }
}

const vazio = new URL('./src/lib/vazio.ts', import.meta.url).pathname

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    base: './',
    plugins: [react(), tailwindcss(), csp(env.VITE_SUPABASE_URL ?? ''), serviceWorker()],
    // jsPDF só usa estes pacotes para converter HTML; aqui não são usados e pesariam no celular.
    resolve: { alias: { html2canvas: vazio, dompurify: vazio, canvg: vazio } },
    build: { target: 'es2022', chunkSizeWarningLimit: 900 },
    server: { port: 5173 }, preview: { port: 4173 },
  }
})
