import { AlertTriangle, CheckCircle2, CircleDashed, CloudAlert, CloudCheck, CloudUpload, Hourglass, Loader2, PauseCircle, Wifi, WifiOff, Wrench, X } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { arquivoDaFoto } from '../lib/dados'
import { rotuloDe, rotuloGeral, useSync, type Rotulo } from '../lib/sync'
import type { Atividade, Foto, Situacao } from '../lib/tipos'

const ESTILO_SITUACAO: Record<Situacao, [string, typeof Wrench]> = {
  'Concluído': ['bg-green-50 text-green-900 border-green-300', CheckCircle2],
  'Em andamento': ['bg-azul-claro text-marinho border-[#a9c5e8]', Wrench],
  'Pendente': ['bg-amber-50 text-amber-950 border-amber-400', CircleDashed],
  'Aguardando material': ['bg-amber-50 text-amber-950 border-amber-400', Hourglass],
  'Aguardando empresa terceirizada': ['bg-amber-50 text-amber-950 border-amber-400', Hourglass],
  'Aguardando autorização': ['bg-amber-50 text-amber-950 border-amber-400', Hourglass],
  'Interrompido': ['bg-red-50 text-red-900 border-red-300', PauseCircle],
}
const selo = 'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold'
export function SeloSituacao({ s }: { s: Situacao }) {
  const [c, I] = ESTILO_SITUACAO[s] ?? ['bg-fundo border-linha', CircleDashed]
  return <span className={`${selo} ${c}`}><I size={14} aria-hidden />{s}</span>
}

const ESTILO_ENVIO: Record<Rotulo, [string, typeof Wrench]> = {
  'SINCRONIZADO': ['bg-green-50 text-green-900 border-green-300', CloudCheck],
  'SINCRONIZANDO': ['bg-azul-claro text-marinho border-[#a9c5e8]', Loader2],
  'AGUARDANDO SINCRONIZAÇÃO': ['bg-amber-50 text-amber-950 border-amber-400', CloudUpload],
  'ERRO DE SINCRONIZAÇÃO': ['bg-red-50 text-red-900 border-red-300', CloudAlert],
}
export function SeloRotulo({ r }: { r: Rotulo }) {
  const [c, I] = ESTILO_ENVIO[r]
  return <span className={`${selo} ${c}`}><I size={14} aria-hidden className={r === 'SINCRONIZANDO' ? 'animate-spin' : ''} />{r}</span>
}
export function SeloEnvio({ a }: { a: Atividade }) { return <SeloRotulo r={rotuloDe(a, useSync().enviando)} /> }
export function SeloRede() {
  const { online } = useSync()
  return <span className={`${selo} ${online ? 'bg-green-50 text-green-900 border-green-300' : 'bg-[#e3e8ee] text-tinta border-[#8592a3]'}`}>{online ? <Wifi size={14} aria-hidden /> : <WifiOff size={14} aria-hidden />}{online ? 'ONLINE' : 'OFFLINE'}</span>
}
export function SeloGeral() { return <SeloRotulo r={rotuloGeral(useSync())} /> }

/** De onde vem o arquivo da foto. O link compartilhado troca por outra origem. */
export const OrigemFoto = createContext<(f: Foto) => Promise<Blob>>(arquivoDaFoto)

export function Imagem({ foto, className = '', cheia = false, imediata = false }: { foto: Foto; className?: string; cheia?: boolean; imediata?: boolean }) {
  const carregar = useContext(OrigemFoto), { online } = useSync()
  const [url, setUrl] = useState<string>(), [falhou, setFalhou] = useState(false), [visivel, setVisivel] = useState(imediata)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (visivel || !ref.current) return
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setVisivel(true) }, { rootMargin: '300px' })
    o.observe(ref.current)
    return () => o.disconnect()
  }, [visivel])
  useEffect(() => {
    if (!visivel) return
    let vivo = true, u = ''
    setFalhou(false)
    carregar(foto).then((b) => { if (vivo) { u = URL.createObjectURL(b); setUrl(u) } }, () => vivo && setFalhou(true))
    return () => { vivo = false; if (u) URL.revokeObjectURL(u) }
  }, [foto.id, visivel, carregar, falhou && online])
  return (
    <div ref={ref} className={`relative overflow-hidden bg-[#e6ebf1] ${className}`}>
      {url ? <img src={url} alt={`Foto ${foto.momento}`} data-foto={foto.id} className={`h-full w-full ${cheia ? 'object-contain' : 'object-cover'}`} />
        : <div className="flex h-full min-h-20 items-center justify-center p-2 text-center text-xs text-suave">{falhou ? 'Foto disponível com internet' : <Loader2 className="animate-spin" size={18} aria-label="Carregando foto" />}</div>}
    </div>
  )
}

export function Galeria({ fotos, imediata, acoes }: { fotos: Foto[]; imediata?: boolean; acoes?: (f: Foto) => ReactNode }) {
  const [aberta, setAberta] = useState<Foto | null>(null)
  if (!fotos.length) return null
  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 print:grid-cols-3">
        {fotos.map((f) => (
          <li key={f.id} className="junto">
            {f.removida_em ? <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-fundo p-2 text-center text-xs text-suave">Foto removida pelo administrador</div> : (
              <button type="button" onClick={() => setAberta(f)} className="block w-full" aria-label={`Ampliar foto ${f.momento}`}><Imagem foto={f} imediata={imediata} className="aspect-[4/3] rounded-lg" /></button>
            )}
            <span className="mt-0.5 block text-xs font-bold text-marinho">{f.momento}</span>
            {!f.removida_em && acoes?.(f)}
          </li>
        ))}
      </ul>
      {aberta && <Janela titulo={`Foto ${aberta.momento}`} fechar={() => setAberta(null)} larga><Imagem foto={aberta} cheia imediata className="h-[70dvh] rounded-lg" /></Janela>}
    </>
  )
}

export function Janela({ titulo, fechar, children, larga }: { titulo: string; fechar: () => void; children: ReactNode; larga?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); fechar() }} onClick={(e) => { if (e.target === ref.current) fechar() }}
      className={`m-auto max-h-[94dvh] w-[calc(100%-1.5rem)] rounded-xl p-0 backdrop:bg-black/60 ${larga ? 'max-w-4xl' : 'max-w-lg'}`}>
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg">{titulo}</h2>
          <button type="button" className="botao-fraco" onClick={fechar} aria-label="Fechar"><X size={22} /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'erro' | 'ok' | 'alerta'; children: ReactNode }) {
  const c = { info: 'bg-azul-claro text-marinho', erro: 'bg-red-50 text-red-900', ok: 'bg-green-50 text-green-900', alerta: 'bg-amber-50 text-amber-950' }[tipo]
  const I = tipo === 'ok' ? CheckCircle2 : AlertTriangle
  return <div role={tipo === 'erro' ? 'alert' : 'status'} className={`flex gap-2 rounded-lg p-3 text-[15px] ${c}`}>{tipo !== 'info' && <I size={19} className="mt-0.5 shrink-0" aria-hidden />}<div className="min-w-0">{children}</div></div>
}
export function SoLocal({ falhou }: { falhou: boolean }) {
  return falhou ? <div className="nao-imprimir"><Aviso tipo="alerta">Sem internet: mostrando só o que está guardado neste aparelho.</Aviso></div> : null
}
export function Vazio({ children }: { children: ReactNode }) { return <p className="rounded-xl border border-dashed border-[#a9b4c2] p-6 text-center text-suave">{children}</p> }
export function Campo({ rotulo, erro, dica, children }: { rotulo: string; erro?: string; dica?: string; children: ReactNode }) {
  return <label className="block"><span className="rotulo">{rotulo}</span>{children}{dica && !erro && <span className="mt-1 block text-sm text-suave">{dica}</span>}{erro && <span className="mt-1 block text-sm font-semibold text-red-800" role="alert">{erro}</span>}</label>
}
export function Titulo({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2"><h1>{children}</h1>{extra}</div>
}
