// Teste obrigatório: modo avião → registro com 5 fotos → fecha tudo → reabre sem internet → internet volta → aparece para a equipe.
import { test, expect, chromium } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preparar, entrar as api, SENHA } from './base.mjs'

const FOTOS = process.env.CAPTURAS // pasta opcional para salvar capturas de tela
const opcoes = { baseURL: 'http://127.0.0.1:4173', viewport: { width: 390, height: 844 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', executablePath: process.env.CHROMIUM || undefined, acceptDownloads: true }
const captura = (p, n) => FOTOS && p.screenshot({ path: join(FOTOS, n + '.png'), fullPage: false })
const entrar = async (p, login) => {
  await p.goto('/')
  await p.getByLabel('Usuário ou e-mail').fill(login)
  await p.getByLabel('Senha').fill(SENHA)
  await p.getByRole('button', { name: 'Entrar' }).click()
  await expect(p.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
}
// Gera fotos de verdade (4000x3000, como as de celular)
const gerarFotos = (p) => p.evaluate(async () => {
  const r = []
  for (let i = 1; i <= 5; i++) {
    const c = document.createElement('canvas'); c.width = 4000; c.height = 3000
    const x = c.getContext('2d'); x.fillStyle = `hsl(${i * 60} 40% 55%)`; x.fillRect(0, 0, 4000, 3000)
    for (let k = 0; k < 300; k++) { x.fillStyle = `hsl(${k * 7} 50% 50%)`; x.fillRect(Math.random() * 4000, Math.random() * 3000, 200, 120) }
    x.fillStyle = '#fff'; x.font = 'bold 900px sans-serif'; x.fillText(String(i), 1700, 1800)
    const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9))
    r.push(await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(b) }))
  }
  return r
}).then((l) => l.map((b, i) => ({ name: `foto${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b, 'base64') })))

test('modo avião com 5 fotos, fechamento, reabertura e sincronização automática', async () => {
  await preparar()
  const os = 'AV-' + Date.now().toString().slice(-7)
  const perfil = mkdtempSync(join(tmpdir(), 'celular-')), colega = mkdtempSync(join(tmpdir(), 'colega-'))
  let cel = await chromium.launchPersistentContext(perfil, opcoes)
  const outro = await chromium.launchPersistentContext(colega, opcoes)
  try {
    let p = cel.pages()[0]
    await entrar(p, 'joao')
    await p.evaluate(() => navigator.serviceWorker.ready)
    await expect(p.getByText('SINCRONIZADO', { exact: true })).toBeVisible()
    const fotos = await gerarFotos(p)

    const q = outro.pages()[0]
    await entrar(q, 'maria')
    await expect(q.getByText('ONLINE', { exact: true })).toBeVisible()

    // ── Modo avião ──
    await cel.setOffline(true)
    await expect(p.getByText('OFFLINE', { exact: true })).toBeVisible()
    await p.getByRole('link', { name: 'Novo registro fotográfico' }).first().click()
    await p.getByLabel('Número da OS').fill(os)
    await p.locator('[data-teste=camera]').setInputFiles(fotos[0])
    await expect(p.getByLabel('Momento da foto 1')).toHaveValue('ANTES')
    await p.getByText('DURANTE', { exact: true }).first().click()
    await p.locator('[data-teste=galeria]').setInputFiles(fotos.slice(1, 3))
    await expect(p.getByLabel('Momento da foto 3')).toHaveValue('DURANTE')

    // Fecha no meio do preenchimento: o rascunho e as 3 fotos voltam
    await cel.close()
    cel = await chromium.launchPersistentContext(perfil, { ...opcoes, offline: true })
    p = cel.pages()[0]
    await p.goto('/#/novo')
    await expect(p.getByText('Recuperamos o registro')).toBeVisible()
    await expect(p.getByLabel('Número da OS')).toHaveValue(os)
    await expect(p.getByLabel('Momento da foto 3')).toBeVisible()

    await p.getByText('DEPOIS', { exact: true }).first().click()
    await p.locator('[data-teste=galeria]').setInputFiles(fotos.slice(3))
    await expect(p.getByLabel('Momento da foto 5')).toHaveValue('DEPOIS')
    await captura(p, '02-novo-registro')
    await p.getByLabel('Disciplina de manutenção').selectOption('Elétrica')
    await p.getByLabel('Setor do hospital').selectOption('UTI adulto')
    await p.getByLabel('Local específico').fill('Leito 12')
    await p.getByLabel('Atividade executada').fill('Substituição do disjuntor e reaperto das conexões do quadro.')
    await p.getByLabel('Situação do serviço').selectOption('Concluído')
    await p.getByRole('button', { name: 'Salvar registro' }).click()
    await expect(p.getByText('Registro salvo neste aparelho')).toBeVisible()
    await expect(p.getByText('AGUARDANDO SINCRONIZAÇÃO').first()).toBeVisible()
    await captura(p, '03-salvo-offline')

    // ── Fecha o aplicativo, "reinicia o aparelho" (processo novo do navegador) e abre ainda sem internet ──
    await cel.close()
    cel = await chromium.launchPersistentContext(perfil, { ...opcoes, offline: true })
    p = cel.pages()[0]
    await p.goto('/#/os/' + os)
    await expect(p.getByText('Substituição do disjuntor')).toBeVisible()
    await expect(p.locator('img[data-foto]')).toHaveCount(5)
    for (const i of await p.locator('img[data-foto]').all()) expect(await i.evaluate((e) => e.decode().then(() => e.naturalWidth))).toBe(1280)
    await expect(p.getByText('OFFLINE', { exact: true })).toBeVisible()
    await captura(p, '04-reaberto-offline')
    const srv = await api('maria')
    expect((await srv.from('atividades').select('id').eq('numero_os', os)).data).toHaveLength(0)

    // PDF também funciona sem internet
    await p.goto('/#/relatorio')
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar PDF' }).click()])
    if (FOTOS) await dl.saveAs(join(FOTOS, 'relatorio.pdf'))

    // ── Internet volta: envia sozinho e aparece no painel da colega, sem ninguém tocar em nada ──
    await cel.setOffline(false)
    await expect(p.getByText('SINCRONIZADO', { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(q.getByText('Substituição', { exact: false })).toHaveCount(0) // dashboard mostra números, não o texto
    await q.getByRole('navigation', { name: 'Navegação' }).getByRole('link', { name: 'Relatório' }).click()
    const cartao = q.locator('article', { hasText: os })
    await expect(cartao).toBeVisible({ timeout: 20_000 })
    // As fotos só são baixadas quando chegam perto da tela (economia de dados)
    await expect(cartao.locator('li')).toHaveCount(5, { timeout: 20_000 })
    await cartao.locator('li').last().scrollIntoViewIfNeeded()
    await expect(cartao.locator('img[data-foto]')).toHaveCount(5, { timeout: 20_000 })
    await captura(q, '05-colega')

    const { data } = await srv.from('atividades').select('*, fotos(*)').eq('numero_os', os)
    expect(data).toHaveLength(1)
    expect(data[0].colaborador_nome).toBe('João Eletricista')
    expect(data[0].fotos.map((f) => f.momento).sort()).toEqual(['ANTES', 'DEPOIS', 'DEPOIS', 'DURANTE', 'DURANTE'])
    for (const f of data[0].fotos) expect((await srv.storage.from('fotos').download(f.caminho)).data.size).toBe(f.bytes)
  } finally { await cel.close().catch(() => {}); await outro.close(); rmSync(perfil, { recursive: true, force: true }); rmSync(colega, { recursive: true, force: true }) }
})

test('queda no meio do envio não perde nem duplica', async () => {
  await preparar()
  const os = 'QD-' + Date.now().toString().slice(-7), dir = mkdtempSync(join(tmpdir(), 'queda-'))
  const c = await chromium.launchPersistentContext(dir, opcoes)
  try {
    const p = c.pages()[0]
    await entrar(p, 'joao')
    await p.evaluate(() => navigator.serviceWorker.ready)
    const fotos = await gerarFotos(p)
    // A 3ª foto chega ao servidor, mas a resposta se perde; depois disso a rede some.
    let n = 0, cortar = true
    await c.route('**/storage/v1/object/fotos/**', async (r) => {
      if (r.request().method() !== 'POST' || !cortar) return r.continue()
      if (++n === 3) { await r.fetch(); return r.abort('connectionreset') }
      if (n > 3) return r.abort('connectionreset')
      return r.continue()
    })
    await p.goto('/#/novo?os=' + os)
    await p.locator('[data-teste=galeria]').setInputFiles(fotos)
    await expect(p.getByLabel('Momento da foto 5')).toBeVisible()
    await p.getByLabel('Disciplina de manutenção').selectOption('Pintura')
    await p.getByLabel('Setor do hospital').selectOption('Lavanderia')
    await p.getByLabel('Local específico').fill('Parede norte')
    await p.getByLabel('Atividade executada').fill('Pintura da parede')
    await p.getByLabel('Situação do serviço').selectOption('Em andamento')
    await p.getByRole('button', { name: 'Salvar registro' }).click()
    await expect.poll(() => n).toBeGreaterThanOrEqual(3)
    await expect(p.getByText('AGUARDANDO SINCRONIZAÇÃO').first()).toBeVisible()
    cortar = false
    await expect(p.getByText('SINCRONIZADO', { exact: true }).first()).toBeVisible({ timeout: 40_000 })
    const { data } = await (await api('maria')).from('atividades').select('*, fotos(*)').eq('numero_os', os)
    expect(data).toHaveLength(1); expect(data[0].fotos).toHaveLength(5)
  } finally { await c.close(); rmSync(dir, { recursive: true, force: true }) }
})
