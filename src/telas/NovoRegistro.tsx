import { Camera, Images, Loader2, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { banco, doPeriodo, gravarMeta, lerMeta, salvarRegistro } from '../lib/banco'
import { normalizarOS, useDisciplinas, useSetores } from '../lib/dados'
import { dataHora, diaDe, hoje, somarDias } from '../lib/datas'
import { prepararFoto } from '../lib/foto'
import { useEu } from '../lib/sessao'
import { sincronizar, useSync } from '../lib/sync'
import { MOMENTOS, SITUACOES, type Atividade, type Foto, type Momento, type Rascunho, type Situacao } from '../lib/tipos'
import { Aviso, Campo, Imagem } from '../ui/pecas'

const VAZIO: Rascunho = { numero_os: '', disciplina: '', setor: '', outroSetor: '', local: '', descricao: '', situacao: '', observacoes: '', fotos: [] }
const OUTRO = '__outro'
const MAX_FOTOS = 60

export function NovoRegistro() {
  const eu = useEu(), nav = useNavigate(), [q] = useSearchParams(), { online } = useSync()
  const chave = `rascunho:${eu.id}`
  const [r, setR] = useState<Rascunho | null>(null), [recuperado, setRecuperado] = useState(false)
  const [momento, setMomento] = useState<Momento>('ANTES'), [processando, setProcessando] = useState(0)
  const [erros, setErros] = useState<Partial<Record<keyof Rascunho, string>>>({}), [erro, setErro] = useState(''), [salvando, setSalvando] = useState(false)
  const [agora, setAgora] = useState(Date.now())
  const disciplinas = useDisciplinas().filter((d) => d.ativo), setores = useSetores().filter((s) => s.ativo)
  const camera = useRef<HTMLInputElement>(null), galeria = useRef<HTMLInputElement>(null)
  const atual = useRef<Rascunho | null>(null), pronto = useRef(false)

  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 20_000); return () => clearInterval(t) }, [])
  useEffect(() => {
    let vivo = true
    void (async () => {
      const salvo = await lerMeta<Rascunho>(chave)
      const os = normalizarOS(q.get('os') ?? '')
      let ini = salvo ?? VAZIO
      if (os && (!salvo || !salvo.numero_os)) {
        const ant = (await doPeriodo(somarDias(hoje(), -365), '9999-12-31')).filter((a) => a.numero_os === os).at(-1)
        ini = { ...ini, numero_os: os, ...(ant && !salvo ? { disciplina: ant.disciplina, setor: ant.setor, local: ant.local } : {}) }
      }
      if (vivo) { atual.current = ini; setR(ini); setRecuperado(!!salvo) }
    })()
    return () => { vivo = false }
  }, [chave, q])

  // Cada alteração é gravada no aparelho; fechar o app no meio do preenchimento não perde nada.
  const mudar = (p: Partial<Rascunho> | ((x: Rascunho) => Partial<Rascunho>)) => {
    if (!atual.current || pronto.current) return
    const novo = { ...atual.current, ...(typeof p === 'function' ? p(atual.current) : p) }
    atual.current = novo; setR(novo)
    void gravarMeta(chave, novo)
    setErros((e) => { const k = Object.keys(typeof p === 'function' ? {} : p) as (keyof Rascunho)[]; const n = { ...e }; k.forEach((i) => delete n[i]); return n })
  }
  if (!r) return null

  const receber = async (e: ChangeEvent<HTMLInputElement>) => {
    const arquivos = [...(e.target.files ?? [])]
    e.target.value = ''
    setErro('')
    for (const [i, a] of arquivos.entries()) {
      if ((atual.current?.fotos.length ?? 0) >= MAX_FOTOS) { setErro(`Limite de ${MAX_FOTOS} fotos por registro.`); break }
      setProcessando(arquivos.length - i)
      try { const f = await prepararFoto(a); mudar((x) => ({ fotos: [...x.fotos, { ...f, momento }] })) } catch (x) { setErro((x as Error).message) }
    }
    setProcessando(0)
  }
  const removerFoto = async (id: string) => { mudar((x) => ({ fotos: x.fotos.filter((f) => f.id !== id) })); await (await banco).delete('arquivos', id) }
  const descartar = async () => {
    if (!confirm('Descartar este rascunho e as fotos dele?')) return
    const db = await banco
    for (const f of r.fotos) await db.delete('arquivos', f.id)
    await db.delete('meta', chave)
    atual.current = VAZIO; setR(VAZIO); setRecuperado(false); setErros({})
  }

  const setorDaLista = !r.setor || setores.some((s) => s.nome === r.setor)
  const escolhaSetor = r.setor === OUTRO || !setorDaLista ? OUTRO : r.setor
  const setorFinal = r.setor === OUTRO ? r.outroSetor.trim() : r.setor

  const salvar = async (e: FormEvent) => {
    e.preventDefault()
    const v: typeof erros = {}
    if (!r.numero_os.trim()) v.numero_os = 'Informe o número da OS.'
    if (!r.disciplina) v.disciplina = 'Escolha a disciplina.'
    if (setorFinal.length < 2) v.setor = 'Informe o setor.'
    if (!r.local.trim()) v.local = 'Informe o local.'
    if (r.descricao.trim().length < 3) v.descricao = 'Descreva o serviço executado.'
    if (!r.situacao) v.situacao = 'Escolha a situação.'
    setErros(v)
    if (Object.keys(v).length) { setErro('Complete os campos destacados.'); setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(), 30); return }
    if (!r.fotos.length && !confirm('Salvar sem nenhuma foto?')) return
    setErro(''); setSalvando(true)
    const id = crypto.randomUUID(), quando = new Date().toISOString()
    const a: Atividade = {
      id, numero_os: normalizarOS(r.numero_os), colaborador_id: eu.id, colaborador_nome: eu.nome, executado_em: quando, dia: diaDe(quando), disciplina: r.disciplina,
      setor: setorFinal, local: r.local.trim(), descricao: r.descricao.trim(), situacao: r.situacao as Situacao, observacoes: r.observacoes.trim(), fotos_previstas: r.fotos.length, envio: 'pendente',
    }
    const fotos: Foto[] = r.fotos.map((f, i) => ({ ...f, atividade_id: id, caminho: `${eu.id}/${id}/${f.id}.jpg`, ordem: i, envio: 'pendente' }))
    try {
      pronto.current = true // impede que uma gravação atrasada do rascunho recrie o que acabou de ser salvo
      await salvarRegistro(a, fotos, chave)
      void sincronizar()
      nav(`/registro/${id}`, { replace: true, state: { salvo: true } })
    } catch (x) { pronto.current = false; setSalvando(false); setErro(`Não foi possível salvar no aparelho. ${(x as Error).message}`) }
  }

  return (
    <form onSubmit={salvar} className="mx-auto max-w-2xl space-y-4" noValidate>
      <h1>Novo registro fotográfico</h1>
      {!online && <Aviso tipo="info">Sem internet. Pode registrar normalmente: tudo fica salvo no aparelho e é enviado quando a conexão voltar.</Aviso>}
      {recuperado && <Aviso tipo="ok"><p>Recuperamos o registro que você estava preenchendo.</p><button type="button" className="mt-1 min-h-11 font-semibold underline" onClick={descartar}>Descartar e começar do zero</button></Aviso>}

      <p className="text-suave"><b className="text-tinta">{eu.nome}</b>, {dataHora(agora)}</p>

      <section className="cartao space-y-4">
        <Campo rotulo="Número da OS" erro={erros.numero_os}><input className="campo text-lg font-semibold" value={r.numero_os} maxLength={40} aria-invalid={!!erros.numero_os} autoCapitalize="characters" autoComplete="off" onChange={(e) => mudar({ numero_os: e.target.value })} /></Campo>

        <fieldset className="space-y-3">
          <legend className="rotulo">Fotografias</legend>
          <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-[#8592a3]" role="radiogroup" aria-label="Momento da foto">
            {MOMENTOS.map((m) => <label key={m} className={`flex min-h-12 items-center justify-center text-[15px] font-bold has-focus-visible:outline-3 ${momento === m ? 'bg-marinho text-white' : 'bg-white text-marinho'}`}><input type="radio" name="momento" className="sr-only" checked={momento === m} onChange={() => setMomento(m)} />{m}</label>)}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="botao-azul min-h-16" onClick={() => camera.current?.click()}><Camera aria-hidden />Fotografar</button>
            <button type="button" className="botao min-h-16" onClick={() => galeria.current?.click()}><Images aria-hidden />Galeria</button>
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={receber} data-teste="camera" />
          <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={receber} data-teste="galeria" />
          <p className="text-sm text-suave">Não fotografe pacientes, prontuários ou telas com dados.</p>
          {!!processando && <p className="flex items-center gap-2 text-suave" role="status"><Loader2 size={18} className="animate-spin" aria-hidden />Guardando {processando} foto(s) no aparelho…</p>}
          {!!r.fotos.length && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {r.fotos.map((f, i) => (
                <li key={f.id} className="space-y-1.5">
                  <Imagem foto={{ ...f, atividade_id: '', caminho: '', ordem: i, envio: 'pendente' }} imediata className="aspect-[4/3] rounded-lg" />
                  <div className="flex gap-1.5">
                    <select className="campo min-w-0 px-2 py-1 text-base" value={f.momento} aria-label={`Momento da foto ${i + 1}`} onChange={(e) => mudar((x) => ({ fotos: x.fotos.map((y) => (y.id === f.id ? { ...y, momento: e.target.value as Momento } : y)) }))}>{MOMENTOS.map((m) => <option key={m}>{m}</option>)}</select>
                    <button type="button" className="botao px-3" aria-label={`Remover foto ${i + 1}`} onClick={() => void removerFoto(f.id)}><Trash2 size={18} /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      </section>

      <section className="cartao space-y-4">
        <Campo rotulo="Disciplina de manutenção" erro={erros.disciplina}>
          <select className="campo" value={r.disciplina} aria-invalid={!!erros.disciplina} onChange={(e) => mudar({ disciplina: e.target.value })}><option value="">Escolha…</option>{disciplinas.map((d) => <option key={d.nome}>{d.nome}</option>)}</select>
        </Campo>
        <Campo rotulo="Setor do hospital" erro={erros.setor}>
          <select className="campo" value={escolhaSetor} aria-invalid={!!erros.setor} onChange={(e) => mudar({ setor: e.target.value })}><option value="">Escolha…</option>{setores.map((s) => <option key={s.nome}>{s.nome}</option>)}<option value={OUTRO}>Outro (digitar)</option></select>
        </Campo>
        {escolhaSetor === OUTRO && <Campo rotulo="Nome do setor"><input className="campo" maxLength={80} value={r.setor === OUTRO ? r.outroSetor : r.setor} onChange={(e) => mudar({ setor: OUTRO, outroSetor: e.target.value })} /></Campo>}
        <Campo rotulo="Local específico" erro={erros.local} dica="Ex.: leito 12, sala 3, corredor do 2º andar"><input className="campo" maxLength={160} value={r.local} aria-invalid={!!erros.local} onChange={(e) => mudar({ local: e.target.value })} /></Campo>
        <Campo rotulo="Atividade executada" erro={erros.descricao}><textarea className="campo" rows={4} maxLength={4000} value={r.descricao} aria-invalid={!!erros.descricao} onChange={(e) => mudar({ descricao: e.target.value })} /></Campo>
        <Campo rotulo="Situação do serviço" erro={erros.situacao}>
          <select className="campo" value={r.situacao} aria-invalid={!!erros.situacao} onChange={(e) => mudar({ situacao: e.target.value as Situacao })}><option value="">Escolha…</option>{SITUACOES.map((s) => <option key={s}>{s}</option>)}</select>
        </Campo>
        <Campo rotulo="Observações adicionais (opcional)"><textarea className="campo" rows={2} maxLength={4000} value={r.observacoes} onChange={(e) => mudar({ observacoes: e.target.value })} /></Campo>
      </section>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button className="botao-azul min-h-14 w-full text-lg" disabled={salvando || !!processando}>{salvando ? 'Salvando…' : 'Salvar registro'}</button>
    </form>
  )
}
