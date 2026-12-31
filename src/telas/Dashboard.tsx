import { Camera, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLocal } from '../lib/banco'
import { osLocais, ultimoPorOS, usePeriodo, useServidor, type ResumoOS } from '../lib/dados'
import { dataBR } from '../lib/datas'
import { podeRegistrar, useEu } from '../lib/sessao'
import { sb } from '../lib/supabase'
import { paginar } from '../lib/sync'
import type { AtividadeComFotos } from '../lib/tipos'
import { Filtros, useFiltrados, useFiltro } from '../ui/filtros'
import { SeloSituacao, SoLocal, Vazio } from '../ui/pecas'

const contar = (l: AtividadeComFotos[], k: 'colaborador_nome' | 'disciplina' | 'setor') => {
  const m = new Map<string, number>()
  for (const a of l) m.set(a[k], (m.get(a[k]) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

export function Dashboard() {
  const eu = useEu(), { f, setF, de, ate } = useFiltro('hoje')
  const { lista: todos, falhou, carregando } = usePeriodo(de, ate)
  const lista = useFiltrados(todos, f)
  const os = lista && [...ultimoPorOS(lista).values()]
  const n = (s: string) => os?.filter((a) => a.situacao === s).length ?? 0
  const outras = os?.filter((a) => /terceirizada|autorização|Interrompido/.test(a.situacao)).length ?? 0
  return (
    <>
      <h1>Dashboard</h1>
      {podeRegistrar(eu) && <Link to="/novo" className="botao-azul min-h-16 w-full text-lg lg:hidden"><Camera aria-hidden />Novo registro fotográfico</Link>}
      <Filtros f={f} setF={setF} />
      <SoLocal falhou={falhou} />
      {lista && os && <>
        <section aria-label="Números do período" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Numero v={lista.length} r={f.periodo === 'hoje' ? 'Atividades hoje' : 'Atividades no período'} forte />
          <Numero v={os.length} r="OS atendidas" forte />
          <Numero v={n('Concluído')} r="Concluídas" />
          <Numero v={n('Em andamento')} r="Em andamento" />
          <Numero v={n('Pendente')} r="Pendentes" />
          <Numero v={n('Aguardando material')} r="Aguardando material" />
          <Numero v={outras} r="Outras esperas ou interrompidas" />
        </section>
        <p className="text-sm text-suave">A situação conta cada OS uma vez, pelo registro mais recente do período.</p>
        {lista.length ? <div className="grid gap-4 md:grid-cols-2">
          <Barras titulo="Registros por colaborador" d={contar(lista, 'colaborador_nome')} />
          <Barras titulo="Registros por disciplina" d={contar(lista, 'disciplina')} />
          <Barras titulo="Registros por setor" d={contar(lista, 'setor')} />
        </div> : <Vazio>{carregando ? 'Buscando registros…' : 'Nenhuma atividade no período e filtros escolhidos.'}</Vazio>}
      </>}
      <EmAberto />
    </>
  )
}

function Numero({ v, r, forte }: { v: number; r: string; forte?: boolean }) {
  return <div className={forte ? 'rounded-xl bg-marinho p-4 text-white' : 'cartao'}><p className="text-3xl font-bold">{v}</p><p className={`text-[15px] leading-tight ${forte ? '' : 'text-suave'}`}>{r}</p></div>
}

function Barras({ titulo, d }: { titulo: string; d: [string, number][] }) {
  const max = Math.max(1, ...d.map((x) => x[1]))
  return (
    <section className="cartao">
      <h2 className="mb-3">{titulo}</h2>
      <table className="w-full text-[15px]"><tbody>
        {d.map(([nome, v]) => (
          <tr key={nome} title={`${nome}: ${v} registro(s)`}>
            <th scope="row" className="w-2/5 py-1.5 pr-3 text-left font-normal break-words">{nome}</th>
            <td className="py-1.5"><div className="flex items-center gap-2"><div className="h-4 min-w-1 rounded-r bg-azul" style={{ width: `${(v / max) * 82}%` }} /><span className="font-semibold tabular-nums">{v}</span></div></td>
          </tr>
        ))}
      </tbody></table>
    </section>
  )
}

/** Pendências de qualquer data: OS cujo último registro não está concluído. */
function EmAberto() {
  const locais = useLocal(osLocais, [])
  const { dados, falhou } = useServidor(async () => {
    const l: ResumoOS[] = []
    await paginar<ResumoOS>((i, f) => sb.from('os_atual').select('*').neq('situacao', 'Concluído').order('executado_em').order('id').range(i, f), async (x) => { l.push(...x) })
    return l
  }, [])
  const base = !falhou && dados ? dados : locais?.filter((o) => o.situacao !== 'Concluído').sort((a, b) => a.executado_em.localeCompare(b.executado_em))
  if (!base?.length) return null
  return (
    <section className="space-y-2">
      <h2 className="pt-2 text-lg!">OS em aberto ({base.length})</h2>
      <p className="text-sm text-suave">Todas as datas, das mais antigas para as mais recentes.</p>
      <ul className="space-y-2">
        {base.slice(0, 30).map((o) => (
          <li key={o.numero_os}><Link to={`/os/${encodeURIComponent(o.numero_os)}`} className="cartao flex items-center gap-3 hover:border-azul">
            <div className="min-w-0 flex-1 space-y-1"><div className="flex flex-wrap items-center gap-2"><b className="text-marinho">OS {o.numero_os}</b><SeloSituacao s={o.situacao} /></div><p className="truncate">{o.descricao}</p><p className="text-sm text-suave">Último registro em {dataBR(o.dia)}, {o.colaborador_nome}. {o.setor}</p></div><ChevronRight className="shrink-0 text-suave" aria-hidden />
          </Link></li>
        ))}
      </ul>
      {base.length > 30 && <p className="text-suave">Mostrando as 30 mais antigas.</p>}
    </section>
  )
}
