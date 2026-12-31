import { useMemo, useState } from 'react'
import { useDisciplinas, usePerfis } from '../lib/dados'
import { hoje, somarDias } from '../lib/datas'
import { SITUACOES, type AtividadeComFotos } from '../lib/tipos'

const PERIODOS = [['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['livre', 'Escolher datas']] as const
export interface Filtro { periodo: string; de: string; ate: string; os: string; colaborador: string; disciplina: string; situacao: string }

export function useFiltro(periodo: string) {
  const [f, setF] = useState<Filtro>({ periodo, de: hoje(), ate: hoje(), os: '', colaborador: '', disciplina: '', situacao: '' })
  const de = f.periodo === 'livre' ? f.de : f.periodo === 'hoje' ? hoje() : somarDias(hoje(), 1 - Number(f.periodo))
  const ate = f.periodo === 'livre' ? (f.ate < f.de ? f.de : f.ate) : hoje()
  return { f, setF, de, ate }
}
export function useFiltrados(lista: AtividadeComFotos[] | undefined, f: Filtro) {
  return useMemo(() => lista?.filter((a) =>
    (!f.os.trim() || a.numero_os.includes(f.os.trim().toUpperCase())) && (!f.colaborador || a.colaborador_id === f.colaborador) &&
    (!f.disciplina || a.disciplina === f.disciplina) && (!f.situacao || a.situacao === f.situacao)), [lista, f])
}

export function Filtros({ f, setF }: { f: Filtro; setF: (f: Filtro) => void }) {
  const disciplinas = useDisciplinas(), perfis = usePerfis()
  const p = (k: keyof Filtro) => ({ className: 'campo', value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const extras = [f.os, f.colaborador, f.disciplina, f.situacao].filter(Boolean).length
  const datas = (k: 'de' | 'ate') => ({ ...p(k), onChange: (e: { target: { value: string } }) => e.target.value && setF({ ...f, [k]: e.target.value }) })
  return (
    <div className="cartao space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <select {...p('periodo')} aria-label="Período">{PERIODOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        {f.periodo === 'livre' && <><input type="date" {...datas('de')} aria-label="De" /><input type="date" {...datas('ate')} aria-label="Até" /></>}
      </div>
      <details open={extras > 0 || undefined}>
        <summary className="min-h-11 cursor-pointer content-center font-semibold text-azul">Filtrar por OS, colaborador, disciplina ou situação{extras > 0 && ` (${extras})`}</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <input {...p('os')} placeholder="Número da OS" aria-label="Número da OS" />
          <select {...p('colaborador')} aria-label="Colaborador"><option value="">Todos os colaboradores</option>{perfis.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
          <select {...p('disciplina')} aria-label="Disciplina"><option value="">Todas as disciplinas</option>{disciplinas.map((x) => <option key={x.nome}>{x.nome}</option>)}</select>
          <select {...p('situacao')} aria-label="Situação"><option value="">Todas as situações</option>{SITUACOES.map((x) => <option key={x}>{x}</option>)}</select>
          {extras > 0 && <button className="botao sm:col-span-2" onClick={() => setF({ ...f, os: '', colaborador: '', disciplina: '', situacao: '' })}>Limpar filtros</button>}
        </div>
      </details>
    </div>
  )
}
