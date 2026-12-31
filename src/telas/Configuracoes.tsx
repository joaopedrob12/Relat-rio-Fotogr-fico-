import { useEffect, useState, type FormEvent } from 'react'
import { backupPeriodo } from '../lib/backup'
import { useConfig, useDisciplinas, useServidor, useSetores } from '../lib/dados'
import { dataBR, hoje } from '../lib/datas'
import { baixarArquivo } from '../lib/pdf'
import { ehAdmin, ehGestor, sair, useEu } from '../lib/sessao'
import { mensagem, sb, semDominio } from '../lib/supabase'
import { sincronizar, useSync } from '../lib/sync'
import { NOME_PAPEL, type Item } from '../lib/tipos'
import { Aviso, Campo, Janela } from '../ui/pecas'
import { AvisoPrivacidade } from './Entrar'
import { descreverLink, type LinkRelatorio } from './Relatorio'

interface EventoInstalar extends Event { prompt(): Promise<void> }
let instalar: EventoInstalar | null = null
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalar = e as EventoInstalar })

export function Configuracoes() {
  const eu = useEu(), { pendentes, online } = useSync()
  const [senha, setSenha] = useState(false), disciplinas = useDisciplinas(), setores = useSetores()
  const instalado = matchMedia('(display-mode: standalone)').matches
  const confirmarSaida = () => {
    if (confirm(pendentes ? `${pendentes} registro(s) ainda não foram enviados. Eles ficam guardados neste aparelho e só serão enviados quando você entrar de novo. Sair mesmo assim?` : 'Sair deste aparelho? Para entrar de novo será preciso internet.')) void sair()
  }
  return (
    <>
      <h1>Configurações</h1>
      <section className="cartao space-y-3">
        <h2>Minha conta</h2>
        <p>{eu.nome}<span className="block text-suave">{NOME_PAPEL[eu.papel]}, usuário {semDominio(eu.login)}</span></p>
        <div className="flex flex-wrap gap-2"><button className="botao" disabled={!online} onClick={() => setSenha(true)}>Trocar senha</button><button className="botao" onClick={confirmarSaida}>Sair</button></div>
      </section>
      {!instalado && <section className="cartao space-y-2">
        <h2>Instalar no celular</h2>
        <p>Instalado, o aplicativo abre sem internet e os dados ficam mais protegidos.</p>
        {instalar ? <button className="botao-azul" onClick={() => void instalar?.prompt()}>Instalar aplicativo</button> : <p className="text-suave">Android: menu do Chrome, "Adicionar à tela inicial". iPhone: no Safari, botão Compartilhar, "Adicionar à Tela de Início".</p>}
      </section>}
      {ehAdmin(eu) && <><Instituicao /><Lista tabela="disciplinas" titulo="Disciplinas" itens={disciplinas} /><Lista tabela="setores" titulo="Setores do hospital" itens={setores} /></>}
      {ehGestor(eu) && <Links />}
      {ehAdmin(eu) && <Backup />}
      <AvisoPrivacidade />
      {senha && <TrocarSenha fechar={() => setSenha(false)} />}
    </>
  )
}

function TrocarSenha({ fechar }: { fechar: () => void }) {
  const eu = useEu(), [a, setA] = useState(''), [n, setN] = useState(''), [erro, setErro] = useState(''), [ok, setOk] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault(); setErro('')
    if (n.length < 8) return setErro('A senha nova precisa de pelo menos 8 caracteres.')
    const c = await sb.auth.signInWithPassword({ email: eu.login, password: a })
    if (c.error) return setErro(c.error.code === 'invalid_credentials' ? 'A senha atual está incorreta.' : mensagem(c.error))
    const { error } = await sb.auth.updateUser({ password: n })
    if (error) return setErro(error.code === 'same_password' ? 'Escolha uma senha diferente da atual.' : mensagem(error))
    setOk(true)
  }
  return <Janela titulo="Trocar senha" fechar={fechar}>{ok ? <Aviso tipo="ok">Senha trocada.</Aviso> : <form onSubmit={enviar} className="space-y-3">
    <Campo rotulo="Senha atual"><input type="password" className="campo" value={a} onChange={(e) => setA(e.target.value)} autoComplete="current-password" /></Campo>
    <Campo rotulo="Senha nova"><input type="password" className="campo" value={n} onChange={(e) => setN(e.target.value)} autoComplete="new-password" /></Campo>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}<button className="botao-azul w-full">Trocar senha</button></form>}</Janela>
}

function Instituicao() {
  const cfg = useConfig(), { online } = useSync(), [v, setV] = useState(cfg), [msg, setMsg] = useState<['ok' | 'erro', string]>()
  const chave = JSON.stringify(cfg)
  useEffect(() => setV(JSON.parse(chave)), [chave])
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const { data, error } = await sb.from('configuracoes').update({ instituicao: v.instituicao.trim(), departamento: v.departamento.trim(), observacao_relatorio: v.observacao_relatorio.trim() }).eq('id', true).select('id')
    if (error || !data.length) return setMsg(['erro', error ? mensagem(error) : 'Seu acesso não permite esta ação.'])
    setMsg(['ok', 'Salvo.']); void sincronizar(true)
  }
  return <form onSubmit={enviar} className="cartao space-y-3"><h2>Cabeçalho do relatório</h2>
    <Campo rotulo="Instituição"><input className="campo" value={v.instituicao} onChange={(e) => setV({ ...v, instituicao: e.target.value })} /></Campo>
    <Campo rotulo="Setor responsável"><input className="campo" value={v.departamento} onChange={(e) => setV({ ...v, departamento: e.target.value })} /></Campo>
    <Campo rotulo="Texto no fim do relatório (opcional)"><textarea className="campo" rows={2} value={v.observacao_relatorio} onChange={(e) => setV({ ...v, observacao_relatorio: e.target.value })} /></Campo>
    {msg && <Aviso tipo={msg[0]}>{msg[1]}</Aviso>}<button className="botao-azul" disabled={!online}>Salvar</button></form>
}

function Lista({ tabela, titulo, itens }: { tabela: 'disciplinas' | 'setores'; titulo: string; itens: Item[] }) {
  const [novo, setNovo] = useState(''), [erro, setErro] = useState(''), { online } = useSync()
  const fim = (error: unknown) => { if (error) setErro((error as { code?: string }).code === '23505' ? 'Já existe na lista.' : mensagem(error)); else { setErro(''); void sincronizar(true) } }
  const incluir = async (e: FormEvent) => { e.preventDefault(); if (novo.trim().length < 2) return setErro('Digite o nome.'); const { error } = await sb.from(tabela).insert({ nome: novo.trim(), ordem: 500 }); fim(error); if (!error) setNovo('') }
  return (
    <details className="cartao"><summary className="cursor-pointer font-bold">{titulo} ({itens.filter((i) => i.ativo).length} em uso)</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-suave">Desmarcar tira o item dos novos registros. Os registros antigos não mudam.</p>
        <ul className="grid sm:grid-cols-2">{itens.map((i) => <li key={i.nome}><label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5" checked={i.ativo} disabled={!online} onChange={async (e) => fim((await sb.from(tabela).update({ ativo: e.target.checked }).eq('nome', i.nome)).error)} />{i.nome}</label></li>)}</ul>
        <form onSubmit={incluir} className="flex gap-2"><input className="campo" value={novo} maxLength={80} onChange={(e) => setNovo(e.target.value)} placeholder="Novo item" aria-label={`Novo item em ${titulo}`} /><button className="botao" disabled={!online}>Incluir</button></form>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    </details>
  )
}

function Links() {
  const [v, setV] = useState(0), [erro, setErro] = useState('')
  const { dados } = useServidor(async () => {
    const { data, error } = await sb.from('links_relatorio').select('id, dia, criado_em, expira_em, revogado_em, acessos, ultimo_acesso_em').is('revogado_em', null).gt('expira_em', new Date().toISOString()).order('criado_em', { ascending: false })
    if (error) throw error
    return data as LinkRelatorio[]
  }, [v])
  const cancelar = async (l: LinkRelatorio) => { const { error } = await sb.from('links_relatorio').update({ revogado_em: new Date().toISOString() }).eq('id', l.id); setErro(error ? mensagem(error) : ''); setV(v + 1) }
  return <section className="cartao space-y-2"><h2>Links de relatório ativos</h2>{dados?.map((l) => <div key={l.id} className="flex items-center gap-3 border-t border-linha pt-2"><p className="flex-1 text-[15px]"><b>Relatório de {dataBR(l.dia)}</b><span className="block text-suave">{descreverLink(l)}</span></p><button className="botao" onClick={() => void cancelar(l)}>Cancelar link</button></div>)}
    {!dados?.length && <p className="text-suave">Nenhum link ativo.</p>}{erro && <Aviso tipo="erro">{erro}</Aviso>}</section>
}

function Backup() {
  const { online } = useSync(), [de, setDe] = useState(hoje().slice(0, 8) + '01'), [ate, setAte] = useState(hoje()), [and, setAnd] = useState(''), [msg, setMsg] = useState<['ok' | 'erro' | 'alerta', string]>()
  const gerar = async () => {
    setMsg(undefined); setAnd('Buscando registros…')
    try {
      const r = await backupPeriodo(de, ate, (n, t) => setAnd(`Baixando fotos: ${n} de ${t}`))
      baixarArquivo(r.blob, `backup-manutencao-${de}-a-${ate}.zip`)
      setMsg(r.faltando ? ['alerta', `Backup com ${r.registros} registros, mas ${r.faltando} foto(s) não puderam ser baixadas. Tente de novo.`] : ['ok', `Backup completo com ${r.registros} registros.`])
    } catch (e) { setMsg(['erro', mensagem(e)]) } finally { setAnd('') }
  }
  return <section className="cartao space-y-3"><h2>Backup</h2><p>Baixa um arquivo com os registros (planilha e dados), as fotos e o histórico de alterações do período. Faça um por mês e guarde em local seguro do hospital.</p>
    <div className="grid grid-cols-2 gap-3"><Campo rotulo="De"><input type="date" className="campo" value={de} onChange={(e) => e.target.value && setDe(e.target.value)} /></Campo><Campo rotulo="Até"><input type="date" className="campo" value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} /></Campo></div>
    <button className="botao" disabled={!online || !!and} onClick={gerar}>{and || 'Baixar backup'}</button>{msg && <Aviso tipo={msg[0]}>{msg[1]}</Aviso>}</section>
}
