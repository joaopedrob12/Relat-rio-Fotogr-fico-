// Primeiro acesso, usuários, link autorizado, edição com histórico, remoção de foto, backup, permissões e saída segura.
import { test, expect } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { preparar, entrar as api, atividade, servico, SENHA } from './base.mjs'

if (process.env.CHROMIUM) test.use({ launchOptions: { executablePath: process.env.CHROMIUM } })
const captura = (p, n) => process.env.CAPTURAS && p.screenshot({ path: join(process.env.CAPTURAS, n + '.png'), fullPage: true })
const entrar = async (p, login, senha = SENHA) => {
  await p.goto('/')
  await p.getByLabel('Usuário ou e-mail').fill(login)
  await p.getByLabel('Senha').fill(senha)
  await p.getByRole('button', { name: 'Entrar' }).click()
}
let joao, a, foto
const os = 'G-' + Date.now().toString().slice(-7)
test.beforeAll(async ({ browser }) => {
  await preparar()
  joao = await api('joao')
  const maria = await api('maria')
  const p = await browser.newPage()
  const b64 = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#7aa'; x.fillRect(0, 0, 800, 600); return c.toDataURL('image/jpeg').split(',')[1] })
  await p.close()
  const img = Buffer.from(b64, 'base64')
  a = atividade(joao.uid, { numero_os: os, fotos_previstas: 1, descricao: 'Reparo no quadro' })
  foto = { id: crypto.randomUUID(), atividade_id: a.id, momento: 'ANTES', bytes: img.length, largura: 800, altura: 600, ordem: 0, criado_por: joao.uid }
  foto.caminho = `${joao.uid}/${a.id}/${foto.id}.jpg`
  expect((await joao.from('atividades').insert(a)).error).toBeNull()
  expect((await joao.storage.from('fotos').upload(foto.caminho, img, { contentType: 'image/jpeg' })).error).toBeNull()
  expect((await joao.from('fotos').insert(foto)).error).toBeNull()
  const l = [['Climatização', 'Centro cirúrgico', 'Aguardando material'], ['Hidráulica', 'Enfermarias', 'Pendente'], ['Hidráulica', 'Lavanderia', 'Em andamento'], ['Pintura', 'Enfermarias', 'Interrompido']]
  for (const [i, [disciplina, setor, situacao]] of l.entries()) await maria.from('atividades').insert(atividade(maria.uid, { numero_os: `${os}${i}`, disciplina, setor, situacao }))
})

test('admin cria usuário; primeiro acesso exige senha nova e aviso de privacidade', async ({ page, browser }) => {
  await entrar(page, 'admin')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('Registros por setor')).toBeVisible()
  await captura(page, '10-dashboard')
  await page.goto('/#/colaboradores')
  await page.getByRole('button', { name: 'Novo usuário' }).click()
  const login = 'novo' + Date.now()
  await page.getByLabel('Nome completo').fill('Carlos Pintor')
  await page.getByLabel('Usuário ou e-mail').fill(login)
  await page.getByRole('button', { name: 'Criar usuário' }).click()
  const senha = await page.locator('[data-teste=senha]').innerText()
  const p2 = await (await browser.newContext()).newPage()
  await entrar(p2, login, senha)
  await expect(p2.getByText('Olá, Carlos Pintor')).toBeVisible()
  await p2.getByLabel(/^Senha nova/).fill('minha-senha-9')
  await p2.getByLabel('Repita a senha nova').fill('minha-senha-9')
  await p2.getByLabel('Li e vou seguir').check()
  await p2.getByRole('button', { name: 'Continuar' }).click()
  await expect(p2.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await p2.context().close()
})

test('admin edita com histórico, remove foto e baixa backup', async ({ page }) => {
  await entrar(page, 'admin')
  await expect(page.getByText('Registros por setor')).toBeVisible()
  await page.goto('/#/registro/' + a.id)
  await page.getByRole('button', { name: 'Editar' }).click()
  await page.getByLabel('Atividade executada').fill('Reparo no quadro elétrico')
  await page.getByRole('button', { name: 'Salvar alterações' }).click()
  await expect(page.getByRole('heading', { name: 'Histórico de alterações' })).toBeVisible()
  await expect(page.getByRole('paragraph').filter({ hasText: /^Reparo no quadro elétrico$/ })).toBeVisible()

  await page.goto('/#/configuracoes')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar backup' }).click()])
  const z = unzipSync(readFileSync(await dl.path()))
  expect(Object.keys(z).some((k) => k.includes(foto.id))).toBe(true)
  expect(new TextDecoder().decode(z['registros.csv'])).toContain(os)

  await page.goto('/#/registro/' + a.id)
  await page.getByRole('button', { name: 'Remover' }).click()
  await page.getByLabel('Motivo').fill('Aparece uma pessoa')
  await page.getByRole('button', { name: 'Remover foto definitivamente' }).click()
  await expect(page.getByText('Foto removida pelo administrador')).toBeVisible()
  expect((await servico.storage.from('fotos').download(foto.caminho)).error).toBeTruthy()
})

test('supervisor não registra; cria link que abre sem login e pode ser cancelado', async ({ page, browser }) => {
  await entrar(page, 'sup')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Novo registro/ })).toHaveCount(0)
  await page.goto('/#/relatorio')
  await page.getByRole('button', { name: 'Compartilhar link' }).click()
  await page.getByRole('button', { name: 'Criar link' }).click()
  const url = await page.getByLabel('Link do relatório').inputValue()
  const ctx = await browser.newContext(), v = await ctx.newPage()
  await v.goto(url)
  await expect(v.locator('article', { hasText: `OS ${os}0` })).toBeVisible()
  await captura(v, '11-link')
  await page.goto('/#/configuracoes')
  await page.getByRole('button', { name: 'Cancelar link' }).first().click()
  await expect(page.getByText('Nenhum link ativo')).toBeVisible()
  await v.reload()
  await expect(v.getByText('Este link não é válido')).toBeVisible()
  await ctx.close()
})

test('sair com registro não enviado preserva o registro até o próximo login', async ({ page, context }) => {
  page.on('dialog', (d) => d.accept())
  await entrar(page, 'joao')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect(page.getByText('SINCRONIZADO', { exact: true })).toBeVisible()
  await context.setOffline(true)
  const n = os + 'S'
  await page.goto('/#/novo?os=' + n)
  await page.getByLabel('Disciplina de manutenção').selectOption('Outros')
  await page.getByLabel('Setor do hospital').selectOption({ label: 'Outro (digitar)' })
  await page.getByLabel('Nome do setor').fill('Capela')
  await page.getByLabel('Local específico').fill('Entrada')
  await page.getByLabel('Atividade executada').fill('Troca de lâmpada')
  await page.getByLabel('Situação do serviço').selectOption('Concluído')
  await page.getByRole('button', { name: 'Salvar registro' }).click()
  await expect(page.getByText('Registro salvo neste aparelho')).toBeVisible()
  await page.goto('/#/configuracoes')
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
  await context.setOffline(false)
  await entrar(page, 'joao')
  await expect.poll(async () => (await joao.from('atividades').select('setor').eq('numero_os', n)).data?.[0]?.setor, { timeout: 20_000 }).toBe('Capela')
})
