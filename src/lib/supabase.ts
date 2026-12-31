import { createClient } from '@supabase/supabase-js'

export const URL_SUPABASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const CHAVE = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) ?? ''
export const configurado = !!URL_SUPABASE && !!CHAVE
export const CHAVE_SESSAO = 'manutencao-hrto-sessao'

// Sinal ruim: nenhuma chamada pode ficar pendurada para sempre.
const comLimite: typeof fetch = async (alvo, op) => {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(new Error('timeout')), 90_000)
  op?.signal?.addEventListener('abort', () => c.abort(op.signal!.reason))
  try { return await fetch(alvo, { ...op, signal: c.signal }) } finally { clearTimeout(t) }
}

export const sb = createClient(URL_SUPABASE || 'http://localhost', CHAVE || 'x', {
  auth: { storageKey: CHAVE_SESSAO, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  global: { fetch: comLimite },
})

export const DOMINIO = '@usuarios.hrto.local'
/** Quem não tem e-mail entra só com o usuário (ex.: joao.silva). */
export const paraEmail = (login: string) => { const l = login.trim().toLowerCase(); return l.includes('@') ? l : l + DOMINIO }
export const semDominio = (login: string) => login.replace(DOMINIO, '')

interface ErroApi { message?: string; status?: number; statusCode?: string | number; code?: string; name?: string }
export function falhaDeRede(e: unknown) {
  const x = e as ErroApi
  const s = Number(x?.status ?? x?.statusCode ?? NaN)
  return !navigator.onLine || s === 0 || s === 408 || s === 429 || s >= 500 ||
    /failed to fetch|fetch failed|load failed|network|timeout|abort|FunctionsFetchError|RetryableFetch/i.test(`${x?.name} ${x?.message}`)
}
export function mensagem(e: unknown): string {
  if (falhaDeRede(e)) return 'Sem conexão com o servidor. Tente de novo quando houver internet.'
  const x = e as ErroApi
  if (x?.code === '42501' || /row-level security|permission denied/i.test(x?.message ?? '')) return 'Seu acesso não permite esta ação. Fale com o administrador.'
  if (x?.code === '23503' && /disciplina/.test(x.message ?? '')) return 'A disciplina escolhida não existe mais no sistema.'
  return x?.message || 'Erro inesperado.'
}
export async function chamarFuncao<T>(nome: string, corpo: unknown): Promise<T> {
  const { data, error } = await sb.functions.invoke(nome, { body: corpo as Record<string, unknown> })
  if (error) {
    const r = (error as { context?: unknown }).context
    if (r instanceof Response) { const j = await r.json().catch(() => null); if (j?.erro) throw new Error(j.erro) }
    throw new Error(mensagem(error))
  }
  return data as T
}
