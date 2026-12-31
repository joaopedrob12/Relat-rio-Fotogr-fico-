import { BarChart3, Camera, CloudUpload, FileClock, FileText, History, LayoutDashboard, Menu, Search, Settings, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { gravarMeta, lerMeta, useLocal } from './lib/banco'
import { useConfig } from './lib/dados'
import { Sessao, podeRegistrar, useEu } from './lib/sessao'
import { configurado } from './lib/supabase'
import { iniciarSync, useSync } from './lib/sync'
import type { Perfil } from './lib/tipos'
import { SeloGeral, SeloRede } from './ui/pecas'
import { Entrar, PrimeiroAcesso } from './telas/Entrar'
import { Dashboard } from './telas/Dashboard'
import { NovoRegistro } from './telas/NovoRegistro'
import { Anteriores, RelatorioDiario } from './telas/Relatorio'
import { Historico } from './telas/Historico'
import { ConsultaOS } from './telas/ConsultaOS'
import { Registro } from './telas/Registro'
import { Colaboradores } from './telas/Colaboradores'
import { Sincronizacao } from './telas/Sincronizacao'
import { Configuracoes } from './telas/Configuracoes'
import { Compartilhado } from './telas/Compartilhado'

export function App() {
  const { pathname } = useLocation()
  if (!configurado) return <main className="mx-auto max-w-lg p-6"><h1>Falta configurar o Supabase</h1><p className="mt-2">Defina VITE_SUPABASE_URL e VITE_SUPABASE_KEY e gere o aplicativo de novo. O passo a passo está no README.</p></main>
  if (pathname.startsWith('/r/')) return <Compartilhado token={pathname.slice(3)} />
  return <Privado />
}

function Privado() {
  const eu = useLocal(async () => (await lerMeta<Perfil>('usuario')) ?? null, [])
  const id = eu?.id
  useEffect(() => { if (id) return iniciarSync() }, [id])
  if (eu === undefined) return null
  if (!eu) return <Entrar />
  if (!eu.ativo) return <Entrar aviso="Seu acesso foi desativado. Registros não enviados continuam guardados neste aparelho." />
  if (eu.trocar_senha || !eu.aceite_privacidade_em) return <PrimeiroAcesso eu={eu} pronto={() => gravarMeta('usuario', { ...eu, trocar_senha: false, aceite_privacidade_em: new Date().toISOString() })} />
  return <Sessao.Provider value={eu}><Moldura /></Sessao.Provider>
}

const MENU = [
  ['/', 'Dashboard', LayoutDashboard], ['/novo', 'Novo registro', Camera], ['/relatorio', 'Relatório diário', FileText],
  ['/historico', 'Histórico de atividades', History], ['/os', 'Consulta de OS', Search], ['/colaboradores', 'Colaboradores', Users],
  ['/anteriores', 'Relatórios anteriores', FileClock], ['/sincronizacao', 'Sincronização', CloudUpload], ['/configuracoes', 'Configurações', Settings],
] as const

function Moldura() {
  const eu = useEu(), cfg = useConfig(), { precisaLogin, pendentes } = useSync(), { pathname } = useLocation()
  const [nova, setNova] = useState<ServiceWorker | null>(null)
  useEffect(() => {
    const f = (e: Event) => setNova((e as CustomEvent<ServiceWorker>).detail)
    window.addEventListener('nova-versao', f)
    return () => window.removeEventListener('nova-versao', f)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const itens = MENU.filter(([r]) => r !== '/novo' || podeRegistrar(eu))
  const registrar = podeRegistrar(eu) && pathname !== '/novo'
  const aba = ({ isActive }: { isActive: boolean }) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${isActive ? 'text-azul' : 'text-suave'}`
  return (
    <div className="lg:flex">
      <aside className="nao-imprimir sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto bg-marinho p-3 text-white lg:flex">
        <p className="px-2 pt-2 pb-4 leading-snug font-bold">{cfg.instituicao}<span className="block text-sm font-normal text-[#c9dbf2]">{cfg.departamento}</span></p>
        {podeRegistrar(eu) && <Link to="/novo" className="mb-3 flex min-h-14 items-center gap-2 rounded-lg bg-white px-3 py-2 leading-tight font-bold text-marinho hover:bg-azul-claro"><Camera className="shrink-0" aria-hidden />Novo registro fotográfico</Link>}
        <nav aria-label="Menu principal" className="space-y-0.5">
          {itens.filter(([r]) => r !== '/novo').map(([r, n, I]) => <NavLink key={r} to={r} end={r === '/'} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-lg px-3 ${isActive ? 'bg-white/20 font-semibold' : 'hover:bg-white/10'}`}><I size={20} aria-hidden />{n}{r === '/sincronizacao' && !!pendentes && <span className="ml-auto rounded-full bg-amber-300 px-2 text-sm font-bold text-black">{pendentes}</span>}</NavLink>)}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="nao-imprimir sticky top-0 z-10 border-b border-linha bg-white pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2">
            <span className="truncate text-sm font-semibold text-marinho">{eu.nome}</span>
            <Link to="/sincronizacao" className="flex flex-wrap items-center gap-1.5 py-1" aria-label="Situação da sincronização"><SeloRede /><SeloGeral /></Link>
          </div>
          {precisaLogin && <Link to="/entrar" className="block bg-amber-100 px-4 py-2.5 text-center font-semibold text-amber-950 underline">Sua sessão terminou. Toque para entrar de novo e enviar os registros.</Link>}
          {nova && <button className="block w-full bg-azul-claro px-4 py-2.5 text-center font-semibold text-marinho underline" onClick={() => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); nova.postMessage('atualizar') }}>Há uma versão nova do aplicativo. Toque para atualizar.</button>}
        </header>
        <main className="mx-auto max-w-5xl space-y-4 p-4 pb-32 lg:pb-10 print:max-w-none print:p-0">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/novo" element={podeRegistrar(eu) ? <NovoRegistro /> : <Navigate to="/" replace />} />
            <Route path="/relatorio/:dia?" element={<RelatorioDiario />} />
            <Route path="/anteriores" element={<Anteriores />} />
            <Route path="/historico" element={<Historico />} />
            <Route path="/os/:numero?" element={<ConsultaOS />} />
            <Route path="/registro/:id" element={<Registro />} />
            <Route path="/colaboradores" element={<Colaboradores />} />
            <Route path="/sincronizacao" element={<Sincronizacao />} />
            <Route path="/configuracoes" element={<Configuracoes />} />
            <Route path="/entrar" element={precisaLogin ? <Entrar embutida /> : <Navigate to="/" replace />} />
            <Route path="/menu" element={<MenuCelular itens={itens} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <nav aria-label="Navegação" className="nao-imprimir fixed inset-x-0 bottom-0 z-20 flex items-end border-t border-linha bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          <NavLink to="/" end className={aba}><BarChart3 size={22} aria-hidden />Dashboard</NavLink>
          <NavLink to="/relatorio" className={aba}><FileText size={22} aria-hidden />Relatório</NavLink>
          {registrar && <Link to="/novo" className="-mt-5 flex w-24 shrink-0 flex-col items-center gap-0.5 text-xs font-bold text-marinho" aria-label="Novo registro fotográfico"><span className="flex size-16 items-center justify-center rounded-full border-4 border-white bg-azul text-white shadow-lg"><Camera size={30} aria-hidden /></span><span className="pb-1.5">Novo registro</span></Link>}
          <NavLink to="/os" className={aba}><Search size={22} aria-hidden />OS</NavLink>
          <NavLink to="/menu" className={aba}><Menu size={22} aria-hidden />Menu</NavLink>
        </nav>
      </div>
    </div>
  )
}

function MenuCelular({ itens }: { itens: readonly (typeof MENU)[number][] }) {
  return <><h1>Menu</h1><nav className="grid gap-2">{itens.map(([r, n, I]) => <Link key={r} to={r} className="cartao flex min-h-14 items-center gap-3 py-3 font-semibold"><I size={22} className="text-azul" aria-hidden />{n}</Link>)}</nav></>
}
