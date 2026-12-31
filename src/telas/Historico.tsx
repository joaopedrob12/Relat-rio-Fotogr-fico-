import { useState } from 'react'
import { usePeriodo } from '../lib/dados'
import { Filtros, useFiltrados, useFiltro } from '../ui/filtros'
import { SoLocal, Vazio } from '../ui/pecas'
import { LinhaRegistro } from '../ui/registro'

export function Historico() {
  const { f, setF, de, ate } = useFiltro('7'), [max, setMax] = useState(50)
  const { lista, falhou, carregando } = usePeriodo(de, ate)
  const l = useFiltrados(lista, f)?.toReversed()
  return (
    <>
      <h1>Histórico de atividades</h1>
      <Filtros f={f} setF={setF} />
      <SoLocal falhou={falhou} />
      {l && <p className="text-suave">{l.length} registro(s), do mais recente para o mais antigo</p>}
      <div className="space-y-2">{l?.slice(0, max).map((a) => <LinhaRegistro key={a.id} a={a} />)}</div>
      {l && l.length > max && <button className="botao w-full" onClick={() => setMax(max + 50)}>Mostrar mais</button>}
      {l && !l.length && <Vazio>{carregando ? 'Buscando registros…' : 'Nenhuma atividade encontrada.'}</Vazio>}
    </>
  )
}
