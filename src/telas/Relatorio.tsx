import { ChevronLeft, ChevronRight, FileDown, Link2, Printer, Share2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { banco } from '../lib/banco'
import { arquivoDaFoto, useConfig, usePeriodo, useServidor } from '../lib/dados'
import { dataBR, dataHora, hoje, porExtenso, somarDias } from '../lib/datas'
import { baixarArquivo, gerarPDF } from '../lib/pdf'
import { ehGestor, useEu } from '../lib/sessao'
import { mensagem, sb } from '../lib/supabase'
import { paginar, useSync } from '../lib/sync'
import { useLocal } from '../lib/banco'
import type { Atividade, AtividadeComFotos, Config } from '../lib/tipos'
import { Aviso, Campo, Janela, SoLocal, Vazio } from '../ui/pecas'
import { CartaoRegistro } from '../ui/registro'

export function CabecalhoRelatorio({ cfg, dia, lista }: { cfg: Config; dia: string; lista: AtividadeComFotos[] }) {
  const n = [[lista.length, 'registro', 'registros'], [new Set(lista.map((a) => a.numero_os)).size, 'ordem de serviço', 'ordens de serviço'], [lista.reduce((s, a) => s + a.fotos.filter((f) => !f.removida_em).length, 0), 'foto', 'fotos'], [new Set(lista.map((a) => a.colaborador_nome)).size, 'colaborador', 'colaboradores']] as const
  return (
    <header className="rounded-xl bg-marinho p-4 text-white">
      <p className="text-lg leading-tight font-bold">{cfg.instituicao}</p>
      <p className="text-[#d6e4f5]">{cfg.departamento}</p>
      <h1 className="mt-3 text-lg!">Relatório fotográfico diário</h1>
      <p className="first-letter:uppercase">{porExtenso(dia)}</p>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">{n.map(([v, um, varios]) => <span key={um}><b className="tabular-nums">{v}</b> {v === 1 ? um : varios}</span>)}</p>
    </header>
  )
}

export function RelatorioDiario() {
  const { dia = hoje() } = useParams(), nav = useNavigate(), eu = useEu(), cfg = useConfig(), { online } = useSync()
  const valido = /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(Date.parse(dia)) ? dia : hoje()
  const { lista, carregando, falhou } = usePeriodo(valido, valido)
  const [ocupado, setOcupado] = useState(''), [aviso, setAviso] = useState(''), [link, setLink] = useState(false), [pronto, setPronto] = useState<File | null>(null)
  const ir = (d: string) => { if (d) { setPronto(null); setAviso(''); nav(`/relatorio/${d}`, { replace: true }) } }
  const nome = `relatorio-fotografico-${valido}.pdf`

  const exportar = async () => {
    setOcupado('pdf'); setAviso(''); setPronto(null)
    try {
      const { blob, faltando } = await gerarPDF(valido, lista ?? [], cfg, arquivoDaFoto)
      baixarArquivo(blob, nome)
      const f = new File([blob], nome, { type: 'application/pdf' })
      if (navigator.canShare?.({ files: [f] })) setPronto(f)
      setAviso(faltando ? `PDF gerado, mas ${faltando} foto(s) não estavam neste aparelho e ficaram de fora. Gere de novo com internet.` : '')
    } catch (e) { setAviso(`Não foi possível gerar o PDF. ${(e as Error).message}`) } finally { setOcupado('') }
  }
  const imprimir = async () => {
    setOcupado('impressao')
    await Promise.allSettled((lista ?? []).flatMap((a) => a.fotos.filter((f) => !f.removida_em).map(arquivoDaFoto)))
    await new Promise((r) => setTimeout(r, 300))
    await Promise.allSettled([...document.querySelectorAll<HTMLImageElement>('img[data-foto]')].map((i) => i.decode()))
    setOcupado('')
    window.print()
  }
  return (
    <>
      <div className="nao-imprimir space-y-3">
        <div className="flex items-center gap-2">
          <button className="botao px-3" aria-label="Dia anterior" onClick={() => ir(somarDias(valido, -1))}><ChevronLeft /></button>
          <input type="date" className="campo flex-1 text-center font-semibold" aria-label="Data do relatório" value={valido} max={hoje()} onChange={(e) => ir(e.target.value)} />
          <button className="botao px-3" aria-label="Próximo dia" disabled={valido >= hoje()} onClick={() => ir(somarDias(valido, 1))}><ChevronRight /></button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button className="botao-azul" disabled={!lista?.length || !!ocupado} onClick={exportar}><FileDown size={20} aria-hidden />{ocupado === 'pdf' ? 'Gerando…' : 'Exportar PDF'}</button>
          <button className="botao" disabled={!lista?.length || !!ocupado} onClick={imprimir}><Printer size={20} aria-hidden />{ocupado === 'impressao' ? 'Preparando…' : 'Imprimir'}</button>
          {ehGestor(eu) && <button className="botao" disabled={!online} onClick={() => setLink(true)}><Link2 size={20} aria-hidden />Compartilhar link</button>}
          {pronto && <button className="botao" onClick={() => void navigator.share({ files: [pronto], title: nome }).catch(() => {})}><Share2 size={20} aria-hidden />Enviar PDF</button>}
          <Link to="/anteriores" className="botao">Anteriores</Link>
        </div>
        {aviso && <Aviso tipo="alerta">{aviso}</Aviso>}
        <SoLocal falhou={falhou} />
      </div>
      {lista && <CabecalhoRelatorio cfg={cfg} dia={valido} lista={lista} />}
      {lista?.map((a) => <CartaoRegistro key={a.id} a={a} imediata={ocupado === 'impressao' || undefined} />)}
      {lista && !lista.length && <Vazio>{carregando ? 'Buscando registros…' : 'Nenhuma atividade registrada nesta data.'}</Vazio>}
      {cfg.observacao_relatorio && !!lista?.length && <p className="text-sm whitespace-pre-wrap text-suave">{cfg.observacao_relatorio}</p>}
      {link && <CriarLink dia={valido} fechar={() => setLink(false)} />}
    </>
  )
}

function CriarLink({ dia, fechar }: { dia: string; fechar: () => void }) {
  const [dias, setDias] = useState('7'), [url, setUrl] = useState(''), [erro, setErro] = useState(''), [copiado, setCopiado] = useState(false)
  const criar = async () => {
    const bruto = crypto.getRandomValues(new Uint8Array(32))
    const token = btoa(String.fromCharCode(...bruto)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
    const { error } = await sb.from('links_relatorio').insert({ token_hash: [...h].map((b) => b.toString(16).padStart(2, '0')).join(''), dia, expira_em: new Date(Date.now() + Number(dias) * 864e5).toISOString() })
    if (error) return setErro(mensagem(error))
    setUrl(`${location.origin}${location.pathname}#/r/${token}`)
  }
  const copiar = async () => { try { await navigator.clipboard.writeText(url); setCopiado(true) } catch { setErro('Selecione o texto e copie manualmente.') } }
  return (
    <Janela titulo="Compartilhar relatório por link" fechar={fechar}>
      <div className="space-y-3">
        {!url ? <>
          <p>Quem tiver o link vê somente o relatório de {dataBR(dia)}, com nomes e fotos, sem precisar de login.</p>
          <Campo rotulo="Válido por"><select className="campo" value={dias} onChange={(e) => setDias(e.target.value)}><option value="1">1 dia</option><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option></select></Campo>
          <button className="botao-azul w-full" onClick={criar}>Criar link</button>
        </> : <>
          <Aviso tipo="ok">Link criado. Copie agora: por segurança ele não é mostrado de novo.</Aviso>
          <textarea className="campo break-all" rows={3} readOnly value={url} aria-label="Link do relatório" onFocus={(e) => e.target.select()} />
          <button className="botao-azul w-full" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar link'}</button>
          <p className="text-sm text-suave">Para cancelar antes do prazo, use Configurações, Links de relatório.</p>
        </>}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    </Janela>
  )
}

interface Dia { dia: string; registros: number; ordens: number; concluidos: number; colaboradores: number }
const resumir = (l: Atividade[]): Dia[] => {
  const m = new Map<string, Atividade[]>()
  for (const a of l) m.set(a.dia, [...(m.get(a.dia) ?? []), a])
  return [...m].map(([dia, v]) => ({ dia, registros: v.length, ordens: new Set(v.map((a) => a.numero_os)).size, concluidos: v.filter((a) => a.situacao === 'Concluído').length, colaboradores: new Set(v.map((a) => a.colaborador_id)).size }))
}
export function Anteriores() {
  const [mes, setMes] = useState(hoje().slice(0, 7))
  const de = `${mes}-01`, ate = `${mes}-31`
  const locais = useLocal(async () => resumir(await (await banco).getAllFromIndex('atividades', 'dia', IDBKeyRange.bound(de, ate))), [mes])
  const { dados, falhou } = useServidor(async () => {
    const l: Dia[] = []
    await paginar<Dia>((i, f) => sb.from('relatorios_dias').select('*').gte('dia', de).lt('dia', somarDias(`${mes}-28`, 4).slice(0, 7) + '-01').order('dia').range(i, f), async (x) => { l.push(...x) })
    return { mes, l }
  }, [mes])
  // O servidor manda; dias que só existem neste aparelho entram também.
  const m = new Map((locais ?? []).map((d) => [d.dia, d]))
  if (dados?.mes === mes) for (const d of dados.l) if (d.registros >= (m.get(d.dia)?.registros ?? 0)) m.set(d.dia, d)
  const lista = [...m.values()].sort((a, b) => b.dia.localeCompare(a.dia))
  return (
    <>
      <h1>Relatórios anteriores</h1>
      <Campo rotulo="Mês"><input type="month" className="campo max-w-60" value={mes} max={hoje().slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)} /></Campo>
      <SoLocal falhou={falhou} />
      <ul className="space-y-2">
        {lista.map((d) => (
          <li key={d.dia}><Link to={`/relatorio/${d.dia}`} className="cartao flex items-center gap-3 hover:border-azul">
            <div className="flex-1"><b className="first-letter:uppercase block">{porExtenso(d.dia)}</b><span className="text-[15px] text-suave">{d.registros} registros, {d.ordens} OS, {d.concluidos} concluídos, {d.colaboradores} colaborador(es)</span></div><ChevronRight className="text-suave" aria-hidden />
          </Link></li>
        ))}
      </ul>
      {!lista.length && locais && <Vazio>Nenhum relatório neste mês.</Vazio>}
    </>
  )
}

export interface LinkRelatorio { id: string; dia: string; criado_em: string; expira_em: string; revogado_em: string | null; acessos: number; ultimo_acesso_em: string | null }
export const descreverLink = (l: LinkRelatorio) => `Vale até ${dataHora(l.expira_em)}. ${l.acessos} acesso(s)${l.ultimo_acesso_em ? `, último em ${dataHora(l.ultimo_acesso_em)}` : ''}.`
