import { Camera } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { entrar, sair } from '../lib/sessao'
import { mensagem, sb } from '../lib/supabase'
import type { Perfil } from '../lib/tipos'
import { Aviso, Campo } from '../ui/pecas'

export function Entrar({ aviso, embutida }: { aviso?: string; embutida?: boolean }) {
  const [login, setLogin] = useState(''), [senha, setSenha] = useState(''), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!login.trim() || !senha) return setErro('Informe usuário e senha.')
    setErro(''); setOcupado(true)
    try { await entrar(login, senha) } catch (x) { setErro((x as Error).message) } finally { setOcupado(false) }
  }
  return (
    <div className={embutida ? '' : 'flex min-h-dvh flex-col items-center justify-center p-4'}>
      <form onSubmit={enviar} className="cartao w-full max-w-md space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-marinho text-white"><Camera aria-hidden /></span>
          <div><h1 className="text-lg! leading-tight">Relatório Fotográfico</h1><p className="text-sm text-suave">Manutenção Predial, Hospital Regional de Teófilo Otoni</p></div>
        </div>
        {aviso && <Aviso tipo="alerta">{aviso}</Aviso>}
        <Campo rotulo="Usuário ou e-mail"><input className="campo" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></Campo>
        <Campo rotulo="Senha"><input className="campo" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" /></Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao-azul w-full" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        <p className="text-sm text-suave">O primeiro acesso neste aparelho precisa de internet. Depois, o aplicativo abre e registra sem conexão.</p>
      </form>
    </div>
  )
}

export function PrimeiroAcesso({ eu, pronto }: { eu: Perfil; pronto: () => Promise<void> }) {
  const [s1, setS1] = useState(''), [s2, setS2] = useState(''), [ciente, setCiente] = useState(false), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (eu.trocar_senha && s1.length < 8) return setErro('A senha nova precisa de pelo menos 8 caracteres.')
    if (eu.trocar_senha && s1 !== s2) return setErro('As duas senhas não são iguais.')
    if (!ciente) return setErro('Marque que leu o aviso para continuar.')
    setErro(''); setOcupado(true)
    try {
      if (eu.trocar_senha) {
        const { error } = await sb.auth.updateUser({ password: s1 })
        if (error) throw new Error(error.code === 'same_password' ? 'Escolha uma senha diferente da provisória.' : mensagem(error))
      }
      const { error } = await sb.rpc('confirmar_primeiro_acesso')
      if (error) throw new Error(mensagem(error))
      await pronto()
      location.reload()
    } catch (x) { setErro((x as Error).message); setOcupado(false) }
  }
  return (
    <main className="mx-auto max-w-lg p-4 py-8">
      <form onSubmit={enviar} className="cartao space-y-4 p-6">
        <h1>Olá, {eu.nome}</h1>
        {eu.trocar_senha && <>
          <p>Crie uma senha só sua. Ela substitui a senha provisória.</p>
          <Campo rotulo="Senha nova" dica="Pelo menos 8 caracteres."><input className="campo" type="password" value={s1} onChange={(e) => setS1(e.target.value)} autoComplete="new-password" /></Campo>
          <Campo rotulo="Repita a senha nova"><input className="campo" type="password" value={s2} onChange={(e) => setS2(e.target.value)} autoComplete="new-password" /></Campo>
        </>}
        <AvisoPrivacidade />
        <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" className="size-5" checked={ciente} onChange={(e) => setCiente(e.target.checked)} />Li e vou seguir estas orientações</label>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao-azul w-full" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Continuar'}</button>
        <button type="button" className="botao-fraco w-full" onClick={() => void sair()}>Sair</button>
      </form>
    </main>
  )
}

export function AvisoPrivacidade() {
  return (
    <section className="rounded-lg bg-azul-claro p-4 text-[15px]">
      <h2>Cuidado com as fotos e os dados</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <li>Fotografe apenas o serviço. Não registre pacientes, acompanhantes, prontuários, telas ou pulseiras de identificação.</li>
        <li>Não escreva nome ou dado de saúde de pacientes nas descrições.</li>
        <li>Seu nome, a data e o horário ficam gravados em cada registro e aparecem no relatório.</li>
        <li>A localização (GPS) gravada nas fotos é removida antes do envio.</li>
        <li>Se uma foto mostrar alguém por engano, avise o administrador para removê-la.</li>
      </ul>
    </section>
  )
}
