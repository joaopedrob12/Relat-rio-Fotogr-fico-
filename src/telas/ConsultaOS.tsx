import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { banco, comFotos, cronologico, useLocal } from '../lib/banco'
import { buscarOS, normalizarOS, osLocais, useServidor, type ResumoOS } from '../lib/dados'
import { dataBR } from '../lib/datas'
import { podeRegistrar, useEu } from '../lib/sessao'
import { sb } from '../lib/supabase'
import { SeloSituacao, SoLocal, Vazio } from '../ui/pecas'
import { CartaoRegistro } from '../ui/registro'

export function ConsultaOS() {
  const { numero } = useParams(), nav = useNavigate()
  const [t, setT] = useState(numero ?? '')
  useEffect(() => setT(numero ?? ''), [numero])
  return (
    <>
      <h1>Consulta de OS</h1>
      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); if (t.trim()) nav(`/os/${encodeURIComponent(normalizarOS(t))}`) }}>
        <input className="campo flex-1 text-lg" value={t} onChange={(e) => setT(e.target.value)} placeholder="Número da OS" aria-label="Número da OS" autoCapitalize="characters" />
        <button className="botao-azul"><Search size={20} aria-hidden />Buscar</button>
      </form>
      {numero ? <LinhaDoTempo key={numero} numero={normalizarOS(numero)} /> : <Sugestoes texto={normalizarOS(t)} />}
    </>
  )
}

function useOSParecidas(texto: string) {
  const locais = useLocal(async () => (await osLocais()).filter((o) => o.numero_os.includes(texto)), [texto])
  const [q, setQ] = useState(texto)
  useEffect(() => { const x = setTimeout(() => setQ(texto), 350); return () => clearTimeout(x) }, [texto])
  const { dados, falhou } = useServidor(async () => {
    const { data, error } = await sb.from('os_atual').select('*').ilike('numero_os', `%${q.replace(/[\\%_]/g, '\\$&')}%`).order('executado_em', { ascending: false }).limit(30)
    if (error) throw error
    return data as ResumoOS[]
  }, [q])
  const m = new Map((locais ?? []).map((o) => [o.numero_os, o]))
  for (const o of dados ?? []) if (o.numero_os.includes(texto) && (m.get(o.numero_os)?.executado_em ?? '') < o.executado_em) m.set(o.numero_os, o)
  return { lista: [...m.values()].sort((a, b) => b.executado_em.localeCompare(a.executado_em)).slice(0, 30), falhou, pronto: !!locais }
}
function Sugestoes({ texto }: { texto: string }) {
  const { lista, falhou, pronto } = useOSParecidas(texto)
  return (
    <>
      <SoLocal falhou={falhou} />
      <h2>{texto ? `OS que contêm "${texto}"` : 'OS com registros mais recentes'}</h2>
      <ul className="space-y-2">{lista.map((o) => <li key={o.numero_os}><Link to={`/os/${encodeURIComponent(o.numero_os)}`} className="cartao flex flex-wrap items-center gap-x-3 gap-y-1 hover:border-azul"><b className="text-marinho">OS {o.numero_os}</b><SeloSituacao s={o.situacao} /><span className="w-full text-sm text-suave">{dataBR(o.dia)}, {o.setor}, {o.disciplina}</span></Link></li>)}</ul>
      {pronto && !lista.length && <Vazio>Nenhuma OS encontrada.</Vazio>}
    </>
  )
}

function LinhaDoTempo({ numero }: { numero: string }) {
  const eu = useEu()
  const lista = useLocal(async () => comFotos((await (await banco).getAllFromIndex('atividades', 'numero_os', numero)).sort(cronologico)), [numero])
  const { carregando, falhou } = useServidor(() => buscarOS(numero), [numero])
  if (!lista) return null
  const ult = lista.at(-1)
  return (
    <>
      <SoLocal falhou={falhou} />
      {ult ? <>
        <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg!">OS {numero}: {lista.length} registro(s)</h2><span className="flex items-center gap-2 text-suave">Situação atual <SeloSituacao s={ult.situacao} /></span></div>
        {podeRegistrar(eu) && <Link className="botao-azul" to={`/novo?os=${encodeURIComponent(numero)}`}>Novo registro nesta OS</Link>}
        <ol className="space-y-4 border-l-3 border-[#a9c5e8] pl-4">
          {lista.map((a) => <li key={a.id} className="relative"><span className="absolute top-5 -left-[24.5px] size-3.5 rounded-full border-2 border-white bg-azul" aria-hidden /><CartaoRegistro a={a} comData /></li>)}
        </ol>
      </> : <>
        <Vazio>{carregando ? 'Buscando…' : `Nenhum registro com o número exato "${numero}".`}</Vazio>
        {!carregando && <Sugestoes texto={numero} />}
      </>}
    </>
  )
}
