import { createContext, useContext } from 'react'
import { gravarMeta, limparAoSair, mudou } from './banco'
import { CHAVE_SESSAO, mensagem, paraEmail, sb } from './supabase'
import { sincronizar } from './sync'
import type { Perfil } from './tipos'

export const Sessao = createContext<Perfil>(null as never)
export const useEu = () => useContext(Sessao)
export const podeRegistrar = (p: Perfil) => p.papel !== 'supervisor'
export const ehAdmin = (p: Perfil) => p.papel === 'administrador'
export const ehGestor = (p: Perfil) => p.papel !== 'colaborador'

export async function entrar(login: string, senha: string) {
  const { data, error } = await sb.auth.signInWithPassword({ email: paraEmail(login), password: senha })
  if (error) {
    if (error.code === 'invalid_credentials') throw new Error('Usuário ou senha incorretos.')
    if (error.code === 'user_banned') throw new Error('Este acesso está desativado. Fale com o administrador.')
    throw new Error(mensagem(error))
  }
  const p = await sb.from('perfis').select('*').eq('id', data.user.id).single()
  if (p.error) throw new Error(mensagem(p.error))
  if (!p.data.ativo) { await sb.auth.signOut({ scope: 'local' }); throw new Error('Este acesso está desativado. Fale com o administrador.') }
  await gravarMeta('usuario', p.data)
  void navigator.storage?.persist?.() // pede ao navegador para nunca apagar os dados por falta de espaço
  mudou()
  void sincronizar(true)
}

export async function sair() {
  await limparAoSair()
  // Sem internet o aviso ao servidor não chega; a saída no aparelho não pode esperar por ele.
  if (navigator.onLine) await Promise.race([sb.auth.signOut({ scope: 'local' }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))])
  localStorage.removeItem(CHAVE_SESSAO)
  location.hash = '#/'
  location.reload()
}
