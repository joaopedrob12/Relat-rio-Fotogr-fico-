// Banco local (IndexedDB). É a fonte de tudo que a tela mostra; a internet só alimenta este banco.
import { openDB, type DBSchema } from 'idb'
import { useEffect, useRef, useState } from 'react'
import type { Atividade, AtividadeComFotos, Foto } from './tipos'

interface Esquema extends DBSchema {
  atividades: { key: string; value: Atividade; indexes: { dia: string; numero_os: string; envio: string } }
  fotos: { key: string; value: Foto; indexes: { atividade_id: string; envio: string } }
  arquivos: { key: string; value: { id: string; dados: ArrayBuffer; em: number }; indexes: { em: number } }
  meta: { key: string; value: unknown }
}

export const banco = openDB<Esquema>('manutencao-hrto', 1, {
  upgrade(db) {
    const a = db.createObjectStore('atividades', { keyPath: 'id' })
    a.createIndex('dia', 'dia'); a.createIndex('numero_os', 'numero_os'); a.createIndex('envio', 'envio')
    const f = db.createObjectStore('fotos', { keyPath: 'id' })
    f.createIndex('atividade_id', 'atividade_id'); f.createIndex('envio', 'envio')
    db.createObjectStore('arquivos', { keyPath: 'id' }).createIndex('em', 'em')
    db.createObjectStore('meta')
  },
  blocking(_a, _b, e) { (e.target as IDBDatabase).close(); location.reload() },
})

// ── Avisos de mudança (também entre abas) ──
const alvo = new EventTarget()
const canal = 'BroadcastChannel' in self ? new BroadcastChannel('manutencao-hrto') : null
if (canal) canal.onmessage = () => alvo.dispatchEvent(new Event('mudou'))
export const mudou = () => { alvo.dispatchEvent(new Event('mudou')); canal?.postMessage(1) }

/** Consulta o banco local e refaz a consulta sempre que ele muda. */
export function useLocal<T>(consulta: () => Promise<T>, deps: unknown[]): T | undefined {
  const [v, setV] = useState<T>()
  const ref = useRef(consulta)
  ref.current = consulta
  useEffect(() => {
    let vivo = true, vez = 0, t: ReturnType<typeof setTimeout> | undefined
    const ler = async () => { const n = ++vez; const r = await ref.current(); if (vivo && n === vez) setV(() => r) }
    const agendar = () => { clearTimeout(t); t = setTimeout(ler, 60) }
    void ler()
    alvo.addEventListener('mudou', agendar)
    return () => { vivo = false; clearTimeout(t); alvo.removeEventListener('mudou', agendar) }
    // eslint-disable-next-line
  }, deps)
  return v
}

export const lerMeta = async <T>(k: string) => (await (await banco).get('meta', k)) as T | undefined
export const gravarMeta = async (k: string, v: unknown) => { await (await banco).put('meta', v, k) }

export async function comFotos(lista: Atividade[]): Promise<AtividadeComFotos[]> {
  const idx = (await banco).transaction('fotos').store.index('atividade_id')
  return Promise.all(lista.map(async (a) => ({ ...a, fotos: (await idx.getAll(a.id)).sort(ordenarFotos) })))
}
const peso = { ANTES: 0, DURANTE: 1, DEPOIS: 2 }
export const ordenarFotos = (a: Foto, b: Foto) => peso[a.momento] - peso[b.momento] || a.ordem - b.ordem
export const cronologico = (a: Atividade, b: Atividade) => a.executado_em.localeCompare(b.executado_em) || a.id.localeCompare(b.id)

export const doPeriodo = async (de: string, ate: string) =>
  (await (await banco).getAllFromIndex('atividades', 'dia', IDBKeyRange.bound(de, ate))).sort(cronologico)

export async function pendentes() {
  const db = await banco
  const [p, e] = await Promise.all([db.getAllFromIndex('atividades', 'envio', 'pendente'), db.getAllFromIndex('atividades', 'envio', 'erro')])
  return [...p, ...e].sort(cronologico)
}

/** Grava registro + fotos em UMA transação e só retorna quando está no disco. */
export async function salvarRegistro(a: Atividade, fotos: Foto[], chaveRascunho: string) {
  const db = await banco
  const tx = db.transaction(['atividades', 'fotos', 'arquivos', 'meta'], 'readwrite', { durability: 'strict' })
  for (const f of fotos) if (!(await tx.objectStore('arquivos').getKey(f.id))) { tx.abort(); await tx.done.catch(() => {}); throw new Error('Uma das fotos não está mais no aparelho. Remova-a e fotografe de novo.') }
  await Promise.all([
    tx.objectStore('atividades').put(a),
    ...fotos.map((f) => tx.objectStore('fotos').put(f)),
    tx.objectStore('meta').delete(chaveRascunho),
    tx.done,
  ])
  mudou()
}

const DIAS_ARQUIVO = 30
/** Libera espaço: apaga do aparelho só cópias antigas de fotos JÁ confirmadas no servidor. */
export async function limparArquivosAntigos() {
  const db = await banco
  const antigos = await db.getAllKeysFromIndex('arquivos', 'em', IDBKeyRange.upperBound(Date.now() - DIAS_ARQUIVO * 864e5))
  for (const id of antigos) {
    const f = await db.get('fotos', id)
    if (f?.envio === 'sincronizado') await db.delete('arquivos', id) // sem linha em "fotos" = rascunho: não apaga
  }
}

/** Ao sair: remove dados compartilhados do aparelho, mas preserva tudo que ainda não foi enviado. */
export async function limparAoSair() {
  const db = await banco
  const guardar = new Set((await pendentes()).map((a) => a.id))
  const tx = db.transaction(['atividades', 'fotos', 'arquivos', 'meta'], 'readwrite')
  const chaves = await tx.objectStore('meta').getAllKeys()
  const protegidas = new Set<string>()
  for (const k of chaves) {
    if (k.startsWith('rascunho:')) ((await tx.objectStore('meta').get(k)) as { fotos?: { id: string }[] })?.fotos?.forEach((f) => protegidas.add(f.id))
    else void tx.objectStore('meta').delete(k)
  }
  for (const id of await tx.objectStore('atividades').getAllKeys()) if (!guardar.has(id)) void tx.objectStore('atividades').delete(id)
  for (const f of await tx.objectStore('fotos').getAll()) if (guardar.has(f.atividade_id)) protegidas.add(f.id); else void tx.objectStore('fotos').delete(f.id)
  for (const id of await tx.objectStore('arquivos').getAllKeys()) if (!protegidas.has(id)) void tx.objectStore('arquivos').delete(id)
  await tx.done
}
