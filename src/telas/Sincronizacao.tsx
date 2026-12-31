import { FileDown, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { copiaPendentes } from '../lib/backup'
import { comFotos, pendentes, useLocal } from '../lib/banco'
import { dataBR, dataHora, hora, hoje } from '../lib/datas'
import { baixarArquivo } from '../lib/pdf'
import { useEu } from '../lib/sessao'
import { sincronizar, useSync } from '../lib/sync'
import { Aviso, SeloEnvio, SeloGeral, SeloRede, Vazio } from '../ui/pecas'

export function Sincronizacao() {
  const s = useSync(), eu = useEu(), [erro, setErro] = useState('')
  const lista = useLocal(async () => comFotos(await pendentes()), [])
  const espaco = useLocal(async () => {
    const e = await navigator.storage?.estimate?.(), p = await navigator.storage?.persisted?.()
    return { usado: (e?.usage ?? 0) / 1048576, livre: ((e?.quota ?? 0) - (e?.usage ?? 0)) / 1073741824, protegido: !!p }
  }, [])
  const exportar = async () => { setErro(''); try { baixarArquivo((await copiaPendentes()).blob, `registros-nao-enviados-${hoje()}.zip`) } catch (e) { setErro((e as Error).message) } }
  return (
    <>
      <h1>Sincronização</h1>
      <section className="cartao space-y-3">
        <div className="flex flex-wrap gap-2"><SeloRede /><SeloGeral /></div>
        <p>{s.pendentes ? `${s.pendentes} registro(s) neste aparelho ainda não chegaram ao servidor.` : 'Tudo o que você registrou neste aparelho está no servidor.'}</p>
        <p className="text-suave">Última sincronização: {s.ultima ? dataHora(s.ultima) : 'ainda não houve'}</p>
        <button className="botao-azul w-full sm:w-auto" disabled={s.sincronizando} onClick={() => void sincronizar(true)}><RefreshCw size={20} className={s.sincronizando ? 'animate-spin' : ''} aria-hidden />{s.sincronizando ? 'Sincronizando…' : 'Sincronizar agora'}</button>
        <p className="text-sm text-suave">O envio é automático com o aplicativo aberto. Se ele estiver fechado quando a internet voltar, o envio acontece ao abri-lo.</p>
      </section>
      <h2>Aguardando envio</h2>
      {lista?.map((a) => (
        <Link key={a.id} to={`/registro/${a.id}`} className="cartao block space-y-1.5 hover:border-azul">
          <div className="flex flex-wrap items-center gap-2"><b className="text-marinho">OS {a.numero_os}</b><SeloEnvio a={a} /></div>
          <p className="text-[15px] text-suave">{dataBR(a.dia)} às {hora(a.executado_em)}. {a.fotos.filter((f) => f.envio === 'sincronizado').length} de {a.fotos.length} fotos enviadas</p>
          {a.envio === 'erro' && <p className="text-[15px] font-semibold text-red-800">{a.erro}</p>}
          {a.colaborador_id !== eu.id && <p className="text-[15px] text-amber-950">Registro de {a.colaborador_nome}. Será enviado quando essa pessoa entrar neste aparelho.</p>}
        </Link>
      ))}
      {lista && !lista.length && <Vazio>Nenhum registro aguardando.</Vazio>}
      {!!lista?.length && <button className="botao" onClick={exportar}><FileDown size={20} aria-hidden />Baixar cópia dos não enviados</button>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {espaco && <p className="text-sm text-suave">Espaço usado: {espaco.usado.toFixed(1)} MB. Disponível para o aplicativo: {espaco.livre.toFixed(1)} GB. {espaco.protegido ? 'Os dados estão protegidos contra limpeza automática.' : 'Instale o aplicativo na tela inicial para o celular não apagar os dados sozinho.'}</p>}
    </>
  )
}
