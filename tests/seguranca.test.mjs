import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import { preparar, entrar, novo, atividade, servico, SENHA, DOM } from './base.mjs'

let adm, sup, joao, maria, a
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])
before(async () => {
  adm = await preparar()
  ;[sup, joao, maria] = await Promise.all(['sup', 'joao', 'maria'].map((l) => entrar(l)))
  a = atividade(joao.uid)
  const { error } = await joao.from('atividades').insert(a)
  assert.equal(error, null)
})
const enviarFoto = async (c, atv, extra = {}) => {
  const id = crypto.randomUUID(), caminho = `${c.uid}/${atv}/${id}.jpg`
  const up = await c.storage.from('fotos').upload(caminho, jpg, { contentType: 'image/jpeg' })
  const linha = { id, atividade_id: atv, momento: 'ANTES', caminho, bytes: jpg.length, largura: 1, altura: 1, ordem: 0, criado_por: c.uid, ...extra }
  return { up, linha, ins: await c.from('fotos').insert(linha) }
}

test('papéis: primeiro usuário é admin, demais recebem o papel definido', async () => {
  const { data } = await adm.from('perfis').select('login, papel, ativo')
  const p = Object.fromEntries(data.map((x) => [x.login.split('@')[0], x]))
  assert.equal(p.admin.papel, 'administrador'); assert.equal(p.sup.papel, 'supervisor'); assert.equal(p.joao.papel, 'colaborador')
  assert.ok(p.joao.ativo)
})
test('anônimo não lê nem grava nada', async () => {
  const c = novo()
  for (const t of ['perfis', 'atividades', 'fotos', 'historico', 'links_relatorio', 'configuracoes', 'os_atual']) {
    const r = await c.from(t).select('*'); assert.ok(r.error, t)
  }
  assert.ok((await c.from('atividades').insert(atividade(joao.uid))).error)
})
test('cadastro público está fechado', async () => {
  assert.ok((await novo().auth.signUp({ email: 'invasor' + DOM, password: SENHA })).error)
})
test('usuário criado sem papel definido pelo servidor entra inativo e não vê dados', async () => {
  const email = `x${Date.now()}${DOM}`
  const { data } = await servico.auth.admin.createUser({ email, password: SENHA, email_confirm: true, user_metadata: { papel: 'administrador' } })
  const c = await entrar(email.split('@')[0])
  assert.equal((await c.from('atividades').select('id')).data.length, 0)
  assert.ok((await c.from('atividades').insert(atividade(data.user.id))).error)
})
test('autor e dia são definidos pelo servidor; registro é visto por todos', async () => {
  const { data } = await maria.from('atividades').select('*').eq('id', a.id).single()
  assert.equal(data.colaborador_nome, 'João Eletricista')
  assert.notEqual(data.dia, '2000-01-01')
  assert.equal(data.numero_os, a.numero_os.toUpperCase())
  assert.equal((await maria.from('atividades').insert(atividade(joao.uid))).error?.code ?? 'sem erro', 'sem erro') // o servidor troca o autor
  const { data: m } = await maria.from('atividades').select('colaborador_id').eq('colaborador_id', maria.uid)
  assert.ok(m.length >= 1)
})
test('reenviar o mesmo UUID não duplica nem altera', async () => {
  const r = await joao.from('atividades').upsert({ ...a, descricao: 'alterada' }, { onConflict: 'id', ignoreDuplicates: true })
  assert.equal(r.error, null)
  const { data } = await joao.from('atividades').select('descricao').eq('id', a.id)
  assert.equal(data.length, 1); assert.equal(data[0].descricao, 'Troca de tomada')
})
test('relógio adiantado é corrigido', async () => {
  const f = atividade(joao.uid, { executado_em: new Date(Date.now() + 864e5 * 3).toISOString() })
  await joao.from('atividades').insert(f)
  const { data } = await joao.from('atividades').select('*').eq('id', f.id).single()
  assert.ok(data.horario_ajustado); assert.ok(new Date(data.executado_em) <= new Date(Date.now() + 5000))
})
test('colaborador e supervisor não editam; ninguém apaga; supervisor não registra', async () => {
  for (const c of [joao, sup]) assert.equal((await c.from('atividades').update({ descricao: 'xxx' }).eq('id', a.id).select()).data?.length ?? 0, 0)
  for (const c of [joao, sup, adm]) assert.ok((await c.from('atividades').delete().eq('id', a.id)).error)
  assert.ok((await sup.from('atividades').insert(atividade(sup.uid))).error)
})
test('edição do admin fica no histórico com autor, antes e depois', async () => {
  const r = await adm.from('atividades').update({ situacao: 'Pendente' }).eq('id', a.id).select()
  assert.equal(r.data.length, 1)
  const { data } = await adm.from('historico').select('*').eq('registro_id', a.id).eq('acao', 'UPDATE')
  assert.equal(data[0].autor_nome, 'Ana Administradora')
  assert.equal(data[0].antes.situacao, 'Concluído'); assert.equal(data[0].depois.situacao, 'Pendente')
  assert.equal((await joao.from('historico').select('id')).data.length, 0)
  assert.ok((await adm.from('historico').delete().gt('id', 0)).error)
})
test('fotos: exige arquivo real, no próprio registro e na própria pasta', async () => {
  const ok = await enviarFoto(joao, a.id); assert.equal(ok.up.error, null); assert.equal(ok.ins.error, null)
  assert.ok((await enviarFoto(joao, a.id, { bytes: 999 })).ins.error, 'tamanho diferente')
  assert.ok((await enviarFoto(maria, a.id)).ins.error, 'registro de outra pessoa')
  const semArquivo = { ...ok.linha, id: crypto.randomUUID() }; semArquivo.caminho = `${joao.uid}/${a.id}/${semArquivo.id}.jpg`
  assert.ok((await joao.from('fotos').insert(semArquivo)).error, 'sem arquivo')
  assert.ok((await maria.storage.from('fotos').upload(`${joao.uid}/x/y.jpg`, jpg, { contentType: 'image/jpeg' })).error)
  assert.ok((await maria.storage.from('fotos').download(ok.linha.caminho)).data)
  assert.ok((await novo().storage.from('fotos').download(ok.linha.caminho)).error)
  await joao.storage.from('fotos').remove([ok.linha.caminho])
  assert.ok((await maria.storage.from('fotos').download(ok.linha.caminho)).data, 'colaborador não apaga arquivo')
})
test('gestão de usuários só para admin; último admin protegido; desativado perde acesso', async () => {
  for (const c of [joao, sup]) assert.ok((await c.functions.invoke('usuarios', { body: { acao: 'criar', nome: 'Zé', login: 'ze' + DOM, papel: 'administrador', senha: SENHA } })).error)
  assert.ok((await joao.from('perfis').update({ papel: 'administrador' }).eq('id', joao.uid)).error)
  assert.ok((await adm.functions.invoke('usuarios', { body: { acao: 'atualizar', id: adm.uid, nome: 'Ana Administradora', papel: 'colaborador', ativo: true } })).error)
  const login = 't' + Date.now()
  const { data } = await adm.functions.invoke('usuarios', { body: { acao: 'criar', nome: 'Temporário', login: login + DOM, papel: 'colaborador', senha: SENHA } })
  const t = await entrar(login)
  assert.ok((await t.from('atividades').select('id')).data.length > 0)
  const d = await adm.functions.invoke('usuarios', { body: { acao: 'atualizar', id: data.id, nome: 'Temporário', papel: 'colaborador', ativo: false } })
  assert.equal(d.error, null)
  assert.equal((await t.from('atividades').select('id')).data?.length ?? 0, 0)
  await assert.rejects(entrar(login))
})
test('link do relatório: só supervisor/admin criam; expira e é revogável', async () => {
  const token = 'k'.repeat(20) + crypto.randomUUID()
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const { data: { dia } } = await joao.from('atividades').select('dia').eq('id', a.id).single()
  const l = { token_hash: h, dia, expira_em: new Date(Date.now() + 864e5).toISOString() }
  assert.ok((await joao.from('links_relatorio').insert(l)).error)
  assert.equal((await sup.from('links_relatorio').insert(l)).error, null)
  const abrir = (t) => novo().functions.invoke('relatorio-publico', { body: { token: t } })
  const r = await abrir(token)
  assert.ok(r.data.atividades.some((x) => x.id === a.id)); assert.ok(Object.keys(r.data.urls).length)
  assert.equal((await fetch('http://127.0.0.1:54321' + Object.values(r.data.urls)[0])).status, 200)
  assert.ok((await abrir('z'.repeat(40))).error)
  await sup.from('links_relatorio').update({ revogado_em: new Date().toISOString() }).eq('dia', dia)
  assert.ok((await abrir(token)).error)
})
