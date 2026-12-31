// Motor de sincronização: envia o que está pendente, confirma no servidor e baixa novidades.
import { useSyncExternalStore } from 'react'
import { banco, gravarMeta, lerMeta, limparArquivosAntigos, mudou, pendentes } from './banco'
import { hoje, somarDias } from './datas'
import { falhaDeRede, mensagem, sb } from './supabase'
import type { Atividade, Foto, Perfil } from './tipos'

interface Estado { online: boolean; sincronizando: boolean; enviando: string | null; pendentes: number; erros: number; ultima: number | null; precisaLogin: boolean }
let estado: Estado = { online: navigator.onLine, sincronizando: false, enviando: null, pendentes: 0, erros: 0, ultima: null, precisaLogin: false }
const ouvintes = new Set<() => void>()
const mudar = (p: Partial<Estado>) => { estado = { ...estado, ...p }; ouvintes.forEach((f) => f()) }
export const useSync = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f) }, () => estado)

export type Rotulo = 'AGUARDANDO SINCRONIZAÇÃO' | 'SINCRONIZANDO' | 'SINCRONIZADO' | 'ERRO DE SINCRONIZAÇÃO'
export const rotuloGeral = (e: Estado): Rotulo =>
  e.enviando ? 'SINCRONIZANDO' : e.erros ? 'ERRO DE SINCRONIZAÇÃO' : e.pendentes ? 'AGUARDANDO SINCRONIZAÇÃO' : 'SINCRONIZADO'
export const rotuloDe = (a: Atividade, enviando: string | null): Rotulo =>
  a.envio === 'sincronizado' ? 'SINCRONIZADO' : enviando === a.id ? 'SINCRONIZANDO' : a.envio === 'erro' ? 'ERRO DE SINCRONIZAÇÃO' : 'AGUARDANDO SINCRONIZAÇÃO'

export async function contar() {
  const p = await pendentes()
  mudar({ pendentes: p.length, erros: p.filter((a) => a.envio === 'erro').length })
}

// ── Baixar ──
type LinhaServidor = Omit<Atividade, 'envio'> & { fotos: Omit<Foto, 'envio'>[] }
export const COLUNAS = '*, fotos(*)'

/** Junta linhas do servidor ao banco local, sem jamais sobrescrever algo ainda não enviado. */
export async function incorporar(linhas: LinhaServidor[]) {
  if (!linhas.length) return
  const tx = (await banco).transaction(['atividades', 'fotos'], 'readwrite')
  const at = tx.objectStore('atividades'), fo = tx.objectStore('fotos')
  let novidade = false
  for (const { fotos, ...a } of linhas) {
    const local = await at.get(a.id)
    if (local && local.envio !== 'sincronizado') continue
    if (local?.atualizado_em === a.atualizado_em) continue
    novidade = true
    void at.put({ ...a, envio: 'sincronizado' })
    for (const f of fotos) void fo.put({ ...f, envio: 'sincronizado' })
  }
  await tx.done
  if (novidade) mudou()
}

export async function paginar<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>, cada: (linhas: T[]) => Promise<void>) {
  for (let i = 0; ; i += 500) {
    const { data, error } = await consulta(i, i + 499)
    if (error) throw error
    const l = data as T[]
    await cada(l)
    if (l.length < 500) return
  }
}

const DIAS_LOCAIS = 60 // histórico mantido no aparelho para consulta sem internet
async function baixar(uid: string) {
  const [perfil, disciplinas, setores, config, perfis] = await Promise.all([
    sb.from('perfis').select('*').eq('id', uid).maybeSingle(),
    sb.from('disciplinas').select('*').order('ordem').order('nome'),
    sb.from('setores').select('*').order('ordem').order('nome'),
    sb.from('configuracoes').select('instituicao, departamento, observacao_relatorio').maybeSingle(),
    sb.from('perfis').select('*').order('nome'),
  ])
  for (const r of [perfil, disciplinas, setores, config, perfis]) if (r.error) throw r.error
  const p = perfil.data as Perfil | null
  await gravarMeta('usuario', p ?? { ...(await lerMeta<Perfil>('usuario')), ativo: false })
  if (!p?.ativo) { mudou(); return }
  await Promise.all([gravarMeta('disciplinas', disciplinas.data), gravarMeta('setores', setores.data), gravarMeta('config', config.data), gravarMeta('perfis', perfis.data)])
  mudou()

  const cursor = await lerMeta<string>('cursor')
  let ultimo = cursor
  await paginar<LinhaServidor>((de, ate) => {
    let q = sb.from('atividades').select(COLUNAS)
    // Volta 2 min no cursor: cobre gravações que terminaram fora de ordem no servidor.
    q = cursor ? q.gt('atualizado_em', new Date(Date.parse(cursor) - 120_000).toISOString()) : q.gte('dia', somarDias(hoje(), -DIAS_LOCAIS))
    return q.order('atualizado_em').order('id').range(de, ate)
  }, async (l) => {
    await incorporar(l)
    const fim = l.at(-1)?.atualizado_em
    if (fim && (!ultimo || fim > ultimo)) ultimo = fim
  })
  if (ultimo) await gravarMeta('cursor', ultimo)
}

// ── Enviar ──
async function enviarUm(a: Atividade) {
  const db = await banco
  const linha = {
    id: a.id, numero_os: a.numero_os, colaborador_id: a.colaborador_id, colaborador_nome: a.colaborador_nome, executado_em: a.executado_em, dia: a.dia,
    disciplina: a.disciplina, setor: a.setor, local: a.local, descricao: a.descricao, situacao: a.situacao, observacoes: a.observacoes, fotos_previstas: a.fotos_previstas,
  }
  // UUID + "ignorar se já existe": repetir o envio nunca duplica.
  const r = await sb.from('atividades').upsert(linha, { onConflict: 'id', ignoreDuplicates: true })
  if (r.error) throw { ...r.error, message: r.error.message, status: r.status }

  const fotos = await db.getAllFromIndex('fotos', 'atividade_id', a.id)
  for (const f of fotos.sort((x, y) => x.ordem - y.ordem)) {
    if (f.envio === 'sincronizado') continue
    const arq = await db.get('arquivos', f.id)
    if (!arq) throw new Error('O arquivo de uma foto não está mais neste aparelho.')
    const up = await sb.storage.from('fotos').upload(f.caminho, new Blob([arq.dados], { type: 'image/jpeg' }), { contentType: 'image/jpeg', cacheControl: '31536000' })
    if (up.error && !/exist|duplicate/i.test(up.error.message)) throw up.error
    // O banco só aceita esta linha se o arquivo estiver no Storage com o mesmo tamanho.
    const ins = await sb.from('fotos').upsert({
      id: f.id, atividade_id: f.atividade_id, momento: f.momento, caminho: f.caminho, bytes: f.bytes, largura: f.largura, altura: f.altura, ordem: f.ordem, criado_por: a.colaborador_id,
    }, { onConflict: 'id', ignoreDuplicates: true })
    if (ins.error) throw { ...ins.error, message: ins.error.message, status: ins.status }
    await db.put('fotos', { ...f, envio: 'sincronizado' })
    mudou()
  }

  // Confirmação: relê do servidor e confere registro e todas as fotos antes de marcar como sincronizado.
  const c = await sb.from('atividades').select(COLUNAS).eq('id', a.id).maybeSingle()
  if (c.error) throw { ...c.error, message: c.error.message, status: c.status }
  const srv = c.data as LinhaServidor | null
  const la = new Set(srv?.fotos.map((f) => f.id))
  if (!srv || fotos.some((f) => !la.has(f.id))) throw new Error('O servidor ainda não confirmou o recebimento completo.')
  const { fotos: _f, ...at } = srv
  await db.put('atividades', { ...at, envio: 'sincronizado' })
  mudou()
}

async function enviarPendentes(uid: string, manual: boolean) {
  const db = await banco
  for (const a of await pendentes()) {
    if (a.colaborador_id !== uid) continue // registro de outra pessoa neste aparelho: espera o login dela
    if (!manual && a.proxima && a.proxima > Date.now()) continue
    mudar({ enviando: a.id })
    try {
      await enviarUm(a)
    } catch (e) {
      if (falhaDeRede(e)) throw e // continua pendente; tenta de novo quando a conexão voltar
      const n = (a.tentativas ?? 0) + 1
      await db.put('atividades', { ...a, envio: 'erro', erro: mensagem(e), tentativas: n, proxima: Date.now() + Math.min(30_000 * 2 ** n, 900_000) })
      mudou()
    } finally {
      await contar()
    }
  }
}

let rodando: Promise<void> | null = null, repetir = false, pedidoManual = false
export function sincronizar(manual = false): Promise<void> {
  pedidoManual ||= manual
  if (rodando) { repetir = true; return rodando }
  rodando = (async () => {
    do { repetir = false; const m = pedidoManual; pedidoManual = false; await rodada(m) } while (repetir && estado.online)
  })().finally(() => { rodando = null })
  return rodando
}

async function rodada(manual: boolean) {
  await contar()
  if (!navigator.onLine) return mudar({ online: false })
  const trabalho = async () => {
    mudar({ sincronizando: true })
    try {
      const { data: { session }, error } = await sb.auth.getSession()
      if (!session) {
        if (error && falhaDeRede(error)) throw error
        if (await lerMeta('usuario')) mudar({ precisaLogin: true, online: true })
        return
      }
      mudar({ precisaLogin: false })
      await enviarPendentes(session.user.id, manual)
      await baixar(session.user.id)
      const agora = Date.now()
      await gravarMeta('ultimaSync', agora)
      mudar({ online: true, ultima: agora })
      void limparArquivosAntigos()
    } catch (e) {
      if (falhaDeRede(e)) mudar({ online: false })
      else console.error('sincronização', e)
    } finally {
      mudar({ sincronizando: false, enviando: null })
      await contar()
    }
  }
  // Uma aba por vez; sem isso, duas abas enviariam a mesma foto em paralelo.
  if (navigator.locks) await navigator.locks.request('manutencao-sync', trabalho); else await trabalho()
}

/** Liga os gatilhos automáticos: volta da internet, retorno ao app, tempo e avisos do servidor. */
export function iniciarSync() {
  const tentar = () => void sincronizar()
  const caiu = () => mudar({ online: false })
  const visivel = () => { if (document.visibilityState === 'visible') tentar() }
  window.addEventListener('online', tentar)
  window.addEventListener('offline', caiu)
  document.addEventListener('visibilitychange', visivel)
  const t = setInterval(() => { if (document.visibilityState === 'visible' && (estado.pendentes || !estado.online)) tentar() }, 15_000)
  const t2 = setInterval(visivel, 120_000)
  let d: ReturnType<typeof setTimeout>
  const canal = sb.channel('atividades')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'atividades' }, () => { clearTimeout(d); d = setTimeout(tentar, 500) })
    .subscribe()
  void lerMeta<number>('ultimaSync').then((u) => { if (u && !estado.ultima) mudar({ ultima: u }) })
  tentar()
  return () => {
    window.removeEventListener('online', tentar); window.removeEventListener('offline', caiu)
    document.removeEventListener('visibilitychange', visivel)
    clearInterval(t); clearInterval(t2); clearTimeout(d); void sb.removeChannel(canal)
  }
}
