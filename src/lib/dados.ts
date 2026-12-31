// Consultas: mostram o que há no aparelho e, com internet, completam com o servidor.
import { useEffect, useState } from 'react'
import { banco, comFotos, cronologico, doPeriodo, useLocal } from './banco'
import { sb } from './supabase'
import { COLUNAS, incorporar, paginar, useSync } from './sync'
import { CONFIG_PADRAO, type Atividade, type Config, type Foto, type Item, type Perfil, type Situacao } from './tipos'
import { lerMeta } from './banco'

export const normalizarOS = (s: string) => s.trim().toUpperCase()

export async function buscarPeriodo(de: string, ate: string) {
  await paginar<Parameters<typeof incorporar>[0][number]>((i, f) =>
    sb.from('atividades').select(COLUNAS).gte('dia', de).lte('dia', ate).order('executado_em').order('id').range(i, f), incorporar)
}
export async function buscarOS(numero: string) {
  await paginar<Parameters<typeof incorporar>[0][number]>((i, f) =>
    sb.from('atividades').select(COLUNAS).eq('numero_os', numero).order('executado_em').order('id').range(i, f), incorporar)
}
export async function buscarAtividade(id: string) {
  const { data, error } = await sb.from('atividades').select(COLUNAS).eq('id', id)
  if (error) throw error
  await incorporar(data as Parameters<typeof incorporar>[0])
}

/** Executa uma busca no servidor quando há conexão. Falha não atrapalha: a tela segue com os dados locais. */
export function useServidor<T>(busca: () => Promise<T>, deps: unknown[]) {
  const { online, ultima } = useSync()
  const [r, setR] = useState<{ dados?: T; carregando: boolean; falhou: boolean }>({ carregando: online, falhou: !online })
  useEffect(() => {
    if (!online) { setR((x) => ({ ...x, carregando: false, falhou: true })); return }
    let vivo = true
    setR((x) => ({ ...x, carregando: true }))
    busca().then((dados) => vivo && setR({ dados, carregando: false, falhou: false }), () => vivo && setR((x) => ({ ...x, carregando: false, falhou: true })))
    return () => { vivo = false }
    // eslint-disable-next-line
  }, [online, ultima, ...deps])
  return r
}

export function usePeriodo(de: string, ate: string) {
  const lista = useLocal(async () => comFotos(await doPeriodo(de, ate)), [de, ate])
  const { carregando, falhou } = useServidor(() => buscarPeriodo(de, ate), [de, ate])
  return { lista, carregando, falhou }
}

export interface ResumoOS { numero_os: string; situacao: Situacao; dia: string; executado_em: string; colaborador_nome: string; disciplina: string; setor: string; local: string; descricao: string }
/** Último registro de cada OS da lista. */
export function ultimoPorOS<T extends Atividade>(lista: T[]) {
  const m = new Map<string, T>()
  for (const a of [...lista].sort(cronologico)) m.set(a.numero_os, a)
  return m
}
export const osLocais = async () => [...ultimoPorOS(await (await banco).getAll('atividades')).values()] as ResumoOS[]

export const useMeta = <T,>(k: string, padrao: T) => useLocal(async () => (await lerMeta<T>(k)) ?? padrao, [k]) ?? padrao
const VAZIO: never[] = []
export const useDisciplinas = () => useMeta<Item[]>('disciplinas', VAZIO)
export const useSetores = () => useMeta<Item[]>('setores', VAZIO)
export const usePerfis = () => useMeta<Perfil[]>('perfis', VAZIO)
export const useConfig = () => useMeta<Config>('config', CONFIG_PADRAO)

// ── Arquivo da foto: do aparelho ou, se preciso, do servidor (e guarda para uso sem internet) ──
let vagas = 4
const fila: (() => void)[] = []
export async function arquivoDaFoto(f: Foto): Promise<Blob> {
  const db = await banco
  const local = await db.get('arquivos', f.id)
  if (local) return new Blob([local.dados], { type: 'image/jpeg' })
  if (vagas > 0) vagas--; else await new Promise<void>((r) => fila.push(r))
  try {
    const { data, error } = await sb.storage.from('fotos').download(f.caminho)
    if (error) throw error
    await db.put('arquivos', { id: f.id, dados: await data.arrayBuffer(), em: Date.now() }).catch(() => {}) // sem espaço: só não guarda
    return data
  } finally {
    const p = fila.shift(); if (p) p(); else vagas++
  }
}
