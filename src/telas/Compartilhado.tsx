import { FileDown, Printer } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ordenarFotos } from '../lib/banco'
import { dataHora } from '../lib/datas'
import { baixarArquivo, gerarPDF } from '../lib/pdf'
import { chamarFuncao, URL_SUPABASE } from '../lib/supabase'
import type { AtividadeComFotos, Config, Foto } from '../lib/tipos'
import { Aviso, OrigemFoto, Vazio } from '../ui/pecas'
import { CartaoRegistro } from '../ui/registro'
import { CabecalhoRelatorio } from './Relatorio'

interface Resposta { dia: string; expira_em: string; config: Config; atividades: AtividadeComFotos[]; urls: Record<string, string> }
/** Página aberta por quem recebeu um link autorizado. Não usa login nem guarda nada no aparelho. */
export function Compartilhado({ token }: { token: string }) {
  const [r, setR] = useState<Resposta | null>(null), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    chamarFuncao<Resposta>('relatorio-publico', { token }).then((x) => setR({ ...x, atividades: x.atividades.map((a) => ({ ...a, envio: 'sincronizado', fotos: a.fotos.sort(ordenarFotos) })) }), (e: Error) => setErro(e.message))
  }, [token])
  const carregar = useCallback(async (f: Foto) => {
    const x = await fetch(URL_SUPABASE + r!.urls[f.id])
    if (!x.ok) throw new Error('foto')
    return x.blob()
  }, [r])
  if (erro) return <main className="mx-auto max-w-lg p-6"><Aviso tipo="erro">{erro}</Aviso></main>
  if (!r) return <p className="p-8 text-center text-suave" role="status">Abrindo relatório…</p>
  const pdf = async () => {
    setOcupado(true)
    try { baixarArquivo((await gerarPDF(r.dia, r.atividades, r.config, carregar)).blob, `relatorio-fotografico-${r.dia}.pdf`) } catch { setErro('Não foi possível gerar o PDF.') } finally { setOcupado(false) }
  }
  return (
    <OrigemFoto.Provider value={carregar}>
      <main className="mx-auto max-w-4xl space-y-4 p-4 print:p-0">
        <CabecalhoRelatorio cfg={r.config} dia={r.dia} lista={r.atividades} />
        <div className="nao-imprimir flex flex-wrap gap-2">
          <button className="botao-azul" disabled={ocupado} onClick={pdf}><FileDown size={20} aria-hidden />{ocupado ? 'Gerando…' : 'Exportar PDF'}</button>
          <button className="botao" onClick={() => window.print()}><Printer size={20} aria-hidden />Imprimir</button>
        </div>
        {r.atividades.map((a) => <CartaoRegistro key={a.id} a={a} publico imediata />)}
        {!r.atividades.length && <Vazio>Nenhuma atividade registrada nesta data.</Vazio>}
        {r.config.observacao_relatorio && <p className="text-sm whitespace-pre-wrap text-suave">{r.config.observacao_relatorio}</p>}
        <p className="nao-imprimir text-sm text-suave">Link válido até {dataHora(r.expira_em)}. Uso restrito a pessoas autorizadas.</p>
      </main>
    </OrigemFoto.Provider>
  )
}
