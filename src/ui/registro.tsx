import { ChevronRight, MapPin, User, Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'
import { dataBR, hora } from '../lib/datas'
import type { AtividadeComFotos } from '../lib/tipos'
import { Galeria, SeloEnvio, SeloSituacao } from './pecas'

/** Cartão completo de um registro: relatório diário e linha do tempo da OS. */
export function CartaoRegistro({ a, comData, imediata, publico }: { a: AtividadeComFotos; comData?: boolean; imediata?: boolean; publico?: boolean }) {
  const faltam = a.fotos_previstas - a.fotos.length
  return (
    <article className="cartao space-y-3" data-registro={a.id}>
      <header className="junto flex flex-wrap items-center gap-x-3 gap-y-2">
        {publico ? <b className="text-lg text-marinho">OS {a.numero_os}</b> : <Link to={`/os/${encodeURIComponent(a.numero_os)}`} className="text-lg font-bold text-marinho underline-offset-4 hover:underline">OS {a.numero_os}</Link>}
        <span className="text-suave tabular-nums">{comData && `${dataBR(a.dia)} às `}{hora(a.executado_em)}</span>
        <SeloSituacao s={a.situacao} />
        {!publico && a.envio !== 'sincronizado' && <SeloEnvio a={a} />}
      </header>
      <dl className="junto grid gap-x-6 gap-y-1 text-[15px] text-suave sm:grid-cols-2">
        <div className="flex gap-1.5"><User size={17} className="mt-0.5 shrink-0" aria-hidden /><dt className="sr-only">Colaborador</dt><dd>{a.colaborador_nome}</dd></div>
        <div className="flex gap-1.5"><Wrench size={17} className="mt-0.5 shrink-0" aria-hidden /><dt className="sr-only">Disciplina</dt><dd>{a.disciplina}</dd></div>
        <div className="flex gap-1.5 sm:col-span-2"><MapPin size={17} className="mt-0.5 shrink-0" aria-hidden /><dt className="sr-only">Setor e local</dt><dd>{a.setor}, {a.local}</dd></div>
      </dl>
      <p className="whitespace-pre-wrap break-words">{a.descricao}</p>
      {a.observacoes && <p className="whitespace-pre-wrap break-words text-[15px] text-suave"><b>Observações:</b> {a.observacoes}</p>}
      <Galeria fotos={a.fotos} imediata={imediata} />
      {faltam > 0 && <p className="text-sm text-amber-900">{faltam} foto(s) ainda sendo enviada(s) pelo aparelho do colaborador.</p>}
      {!publico && <Link to={`/registro/${a.id}`} className="botao-fraco nao-imprimir -mb-2 -ml-2.5">Abrir registro <ChevronRight size={16} aria-hidden /></Link>}
    </article>
  )
}

/** Linha compacta para listas longas. */
export function LinhaRegistro({ a }: { a: AtividadeComFotos }) {
  return (
    <Link to={`/registro/${a.id}`} className="cartao flex items-center gap-3 hover:border-azul" data-registro={a.id}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-marinho">OS {a.numero_os}</b><SeloSituacao s={a.situacao} />{a.envio !== 'sincronizado' && <SeloEnvio a={a} />}</div>
        <p className="truncate">{a.descricao}</p>
        <p className="text-sm text-suave">{dataBR(a.dia)} às {hora(a.executado_em)}. {a.colaborador_nome}, {a.disciplina}. {a.setor}. {a.fotos.length} foto(s)</p>
      </div>
      <ChevronRight className="shrink-0 text-suave" aria-hidden />
    </Link>
  )
}
