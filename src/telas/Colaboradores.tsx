import { UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { usePerfis } from '../lib/dados'
import { ehAdmin, useEu } from '../lib/sessao'
import { chamarFuncao, paraEmail, semDominio } from '../lib/supabase'
import { sincronizar, useSync } from '../lib/sync'
import { NOME_PAPEL, type Papel, type Perfil } from '../lib/tipos'
import { Aviso, Campo, Janela, Titulo } from '../ui/pecas'

const PODE: Record<Papel, string> = {
  administrador: 'Gerencia usuários e configurações, edita registros e gera relatórios.',
  supervisor: 'Acompanha atividades, OS, pendências e relatórios. Não registra nem edita.',
  colaborador: 'Registra atividades com fotos e consulta os registros da equipe.',
}
const senhaProvisoria = () => { const l = 'abcdefghjkmnpqrstuvwxyz23456789'; return [...crypto.getRandomValues(new Uint32Array(10))].map((n) => l[n % l.length]).join('') }

export function Colaboradores() {
  const eu = useEu(), perfis = usePerfis(), { online } = useSync(), adm = ehAdmin(eu)
  const [aberto, setAberto] = useState<Perfil | 'novo' | null>(null)
  return (
    <>
      <Titulo extra={adm && <button className="botao-azul" disabled={!online} onClick={() => setAberto('novo')}><UserPlus size={20} aria-hidden />Novo usuário</button>}>Colaboradores</Titulo>
      {adm && !online && <Aviso tipo="alerta">Gerenciar usuários precisa de internet.</Aviso>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {perfis.map((p) => (
          <li key={p.id} className="cartao flex items-center gap-3">
            <div className="min-w-0 flex-1"><b className="break-words">{p.nome}</b><p className="text-sm break-words text-suave">{NOME_PAPEL[p.papel]}{adm && `, usuário ${semDominio(p.login)}`}{!p.ativo && ', desativado'}</p></div>
            {adm && <button className="botao-fraco" disabled={!online} aria-label={`Editar ${p.nome}`} onClick={() => setAberto(p)}>Editar</button>}
          </li>
        ))}
      </ul>
      {aberto && <Editor p={aberto === 'novo' ? null : aberto} fechar={() => setAberto(null)} />}
    </>
  )
}

function Editor({ p, fechar }: { p: Perfil | null; fechar: () => void }) {
  const [nome, setNome] = useState(p?.nome ?? ''), [login, setLogin] = useState(''), [papel, setPapel] = useState<Papel>(p?.papel ?? 'colaborador'), [ativo, setAtivo] = useState(p?.ativo ?? true)
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false), [entrega, setEntrega] = useState<{ login: string; senha: string } | null>(null)
  const agir = async (f: () => Promise<void>) => { setErro(''); setOcupado(true); try { await f(); void sincronizar(true) } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) } }
  const enviar = (e: FormEvent) => {
    e.preventDefault()
    if (nome.trim().length < 2) return setErro('Informe o nome.')
    if (!p && !/^[^\s@]+(@[^\s@]+\.[^\s@]+)?$/.test(login.trim())) return setErro('Informe um usuário sem espaços, como joao.silva, ou um e-mail.')
    void agir(async () => {
      if (p) { await chamarFuncao('usuarios', { acao: 'atualizar', id: p.id, nome, papel, ativo }); fechar(); return }
      const senha = senhaProvisoria()
      await chamarFuncao('usuarios', { acao: 'criar', nome, login: paraEmail(login), papel, senha })
      setEntrega({ login: login.trim().toLowerCase(), senha })
    })
  }
  const redefinir = () => { if (p && confirm(`Criar uma senha provisória para ${p.nome}? A senha atual deixa de funcionar.`)) void agir(async () => { const senha = senhaProvisoria(); await chamarFuncao('usuarios', { acao: 'redefinir_senha', id: p.id, senha }); setEntrega({ login: semDominio(p.login), senha }) }) }
  if (entrega) return (
    <Janela titulo="Acesso pronto" fechar={fechar}>
      <div className="space-y-3"><p>Entregue estes dados a {nome}. A senha será trocada no primeiro acesso e não aparece de novo aqui.</p>
        <dl className="rounded-lg bg-azul-claro p-4 text-lg"><div>Usuário: <b data-teste="login">{entrega.login}</b></div><div>Senha provisória: <b className="font-mono" data-teste="senha">{entrega.senha}</b></div></dl>
        <button className="botao-azul w-full" onClick={fechar}>Concluir</button></div>
    </Janela>
  )
  return (
    <Janela titulo={p ? 'Editar usuário' : 'Novo usuário'} fechar={fechar}>
      <form onSubmit={enviar} className="space-y-4">
        <Campo rotulo="Nome completo"><input className="campo" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></Campo>
        {!p && <Campo rotulo="Usuário ou e-mail" dica="Para quem não tem e-mail, use algo como joao.silva"><input className="campo" value={login} autoCapitalize="none" onChange={(e) => setLogin(e.target.value)} /></Campo>}
        <fieldset className="space-y-2"><legend className="rotulo">Nível de acesso</legend>
          {(Object.keys(PODE) as Papel[]).map((x) => <label key={x} className={`flex gap-3 rounded-lg border p-3 ${papel === x ? 'border-azul bg-azul-claro' : 'border-linha'}`}><input type="radio" name="papel" className="mt-1 size-4 shrink-0" checked={papel === x} onChange={() => setPapel(x)} /><span><b>{NOME_PAPEL[x]}</b><span className="block text-sm text-suave">{PODE[x]}</span></span></label>)}
        </fieldset>
        {p && <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" className="size-5" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />Acesso ativo</label>}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao-azul w-full" disabled={ocupado}>{ocupado ? 'Salvando…' : p ? 'Salvar' : 'Criar usuário'}</button>
        {p && <button type="button" className="botao w-full" disabled={ocupado} onClick={redefinir}>Gerar nova senha provisória</button>}
      </form>
    </Janela>
  )
}
