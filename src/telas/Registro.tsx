import { useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { banco, comFotos, useLocal } from '../lib/banco'
import { buscarAtividade, useDisciplinas, useServidor } from '../lib/dados'
import { dataBR, dataHora, hora } from '../lib/datas'
import { ehAdmin, ehGestor, podeRegistrar, useEu } from '../lib/sessao'
import { mensagem, sb } from '../lib/supabase'
import { sincronizar, useSync } from '../lib/sync'
import { SITUACOES, type AtividadeComFotos, type Foto } from '../lib/tipos'
import { Aviso, Campo, Galeria, Janela, SeloEnvio, SeloSituacao, Vazio } from '../ui/pecas'

export function Registro() {
  const { id = '' } = useParams(), eu = useEu(), { online } = useSync(), salvo = (useLocation().state as { salvo?: boolean } | null)?.salvo
  const a = useLocal(async () => { const x = await (await banco).get('atividades', id); return x ? (await comFotos([x]))[0] : null }, [id])
  const { carregando } = useServidor(() => buscarAtividade(id), [id])
  const [editar, setEditar] = useState(false), [remover, setRemover] = useState<Foto | null>(null)
  if (a === undefined) return null
  if (!a) return <Vazio>{carregando ? 'Buscando registro…' : 'Registro não encontrado neste aparelho. Conecte-se à internet para buscá-lo.'}</Vazio>
  const enviado = a.envio === 'sincronizado'
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {salvo && <Aviso tipo="ok">{enviado ? 'Registro salvo e recebido pelo servidor.' : 'Registro salvo neste aparelho. O envio é automático quando houver internet.'}</Aviso>}
      <div className="flex flex-wrap items-center gap-3"><h1>OS {a.numero_os}</h1><SeloSituacao s={a.situacao} /><SeloEnvio a={a} /></div>
      {a.envio === 'erro' && <Aviso tipo="erro">{a.erro} Os dados continuam guardados no aparelho.</Aviso>}
      <section className="cartao space-y-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 [&_dt]:text-sm [&_dt]:text-suave [&_dd]:font-semibold [&_dd]:break-words">
          <div><dt>Colaborador</dt><dd>{a.colaborador_nome}</dd></div>
          <div><dt>Data e horário</dt><dd>{dataBR(a.dia)} às {hora(a.executado_em)}</dd></div>
          <div><dt>Disciplina</dt><dd>{a.disciplina}</dd></div>
          <div><dt>Setor</dt><dd>{a.setor}</dd></div>
          <div className="col-span-2"><dt>Local</dt><dd>{a.local}</dd></div>
        </dl>
        <div><h2 className="text-sm! font-normal! text-suave">Atividade executada</h2><p className="whitespace-pre-wrap break-words">{a.descricao}</p></div>
        {a.observacoes && <div><h2 className="text-sm! font-normal! text-suave">Observações</h2><p className="whitespace-pre-wrap break-words">{a.observacoes}</p></div>}
        <Galeria fotos={a.fotos} acoes={ehAdmin(eu) && enviado ? (f) => <button className="min-h-11 text-sm font-semibold text-red-800 underline" onClick={() => setRemover(f)}>Remover</button> : undefined} />
        {!a.fotos.length && <p className="text-suave">Sem fotos.</p>}
        {a.recebido_em && <p className="text-sm text-suave">Recebido pelo servidor em {dataHora(a.recebido_em)}.{a.horario_ajustado && ' O relógio do aparelho estava adiantado; foi usado o horário do servidor.'}</p>}
      </section>
      <div className="flex flex-wrap gap-2">
        <Link className="botao" to={`/os/${encodeURIComponent(a.numero_os)}`}>Ver linha do tempo da OS</Link>
        {podeRegistrar(eu) && <Link className="botao" to={`/novo?os=${encodeURIComponent(a.numero_os)}`}>Novo registro nesta OS</Link>}
        {ehAdmin(eu) && enviado && <button className="botao" disabled={!online} onClick={() => setEditar(true)}>Editar</button>}
      </div>
      {ehGestor(eu) && enviado && <Alteracoes a={a} />}
      {editar && <Edicao a={a} fechar={() => setEditar(false)} />}
      {remover && <RemoverFoto f={remover} fechar={() => setRemover(null)} />}
    </div>
  )
}

function Edicao({ a, fechar }: { a: AtividadeComFotos; fechar: () => void }) {
  const [v, setV] = useState({ numero_os: a.numero_os, disciplina: a.disciplina, setor: a.setor, local: a.local, descricao: a.descricao, situacao: a.situacao, observacoes: a.observacoes })
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false), disciplinas = useDisciplinas()
  const p = (k: keyof typeof v) => ({ className: 'campo', value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) })
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!v.numero_os.trim() || v.setor.trim().length < 2 || !v.local.trim() || v.descricao.trim().length < 3) return setErro('OS, setor, local e descrição são obrigatórios.')
    setOcupado(true)
    const { data, error } = await sb.from('atividades').update(v).eq('id', a.id).select('id')
    if (error || !data.length) { setErro(error ? mensagem(error) : 'Seu acesso não permite esta ação.'); setOcupado(false); return }
    await sincronizar(true); fechar()
  }
  return (
    <Janela titulo="Editar registro" fechar={fechar}>
      <form onSubmit={enviar} className="space-y-3">
        <p className="text-sm text-suave">Autor, data e fotos não mudam. A versão anterior fica no histórico de alterações.</p>
        <Campo rotulo="Número da OS"><input {...p('numero_os')} maxLength={40} /></Campo>
        <Campo rotulo="Situação"><select {...p('situacao')}>{SITUACOES.map((s) => <option key={s}>{s}</option>)}</select></Campo>
        <Campo rotulo="Disciplina"><select {...p('disciplina')}>{disciplinas.map((d) => <option key={d.nome}>{d.nome}</option>)}</select></Campo>
        <Campo rotulo="Setor"><input {...p('setor')} maxLength={80} /></Campo>
        <Campo rotulo="Local"><input {...p('local')} maxLength={160} /></Campo>
        <Campo rotulo="Atividade executada"><textarea rows={4} {...p('descricao')} maxLength={4000} /></Campo>
        <Campo rotulo="Observações"><textarea rows={2} {...p('observacoes')} maxLength={4000} /></Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao-azul w-full" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar alterações'}</button>
      </form>
    </Janela>
  )
}

function RemoverFoto({ f, fechar }: { f: Foto; fechar: () => void }) {
  const [motivo, setMotivo] = useState(''), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (motivo.trim().length < 5) return setErro('Descreva o motivo.')
    setOcupado(true)
    // Marca primeiro, apaga depois: se a segunda etapa falhar, a foto já saiu dos relatórios e dá para repetir.
    const m = await sb.from('fotos').update({ removida_em: new Date().toISOString(), motivo_remocao: motivo.trim() }).eq('id', f.id).select('id')
    if (m.error || !m.data.length) { setErro(m.error ? mensagem(m.error) : 'Seu acesso não permite esta ação.'); setOcupado(false); return }
    const d = await sb.storage.from('fotos').remove([f.caminho])
    if (d.error) { setErro('A foto saiu dos relatórios, mas o arquivo ainda não foi apagado do servidor. Tente de novo.'); setOcupado(false); return }
    await (await banco).delete('arquivos', f.id)
    await sincronizar(true); fechar()
  }
  return (
    <Janela titulo="Remover foto" fechar={fechar}>
      <form onSubmit={enviar} className="space-y-3">
        <p>O arquivo é apagado do servidor e não pode ser recuperado. O motivo e quem removeu ficam no histórico.</p>
        <Campo rotulo="Motivo"><input className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: aparece um paciente" /></Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao-azul w-full bg-red-800! hover:bg-red-900!" disabled={ocupado}>{ocupado ? 'Removendo…' : 'Remover foto definitivamente'}</button>
      </form>
    </Janela>
  )
}

const NOMES: Record<string, string> = { numero_os: 'OS', situacao: 'Situação', disciplina: 'Disciplina', setor: 'Setor', local: 'Local', descricao: 'Descrição', observacoes: 'Observações', momento: 'Momento da foto', motivo_remocao: 'Foto removida, motivo' }
interface Alteracao { id: number; acao: string; autor_nome: string | null; em: string; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null }
function Alteracoes({ a }: { a: AtividadeComFotos }) {
  const { dados } = useServidor(async () => {
    const { data, error } = await sb.from('historico').select('id, acao, autor_nome, em, antes, depois').in('registro_id', [a.id, ...a.fotos.map((f) => f.id)]).eq('acao', 'UPDATE').order('id', { ascending: false })
    if (error) throw error
    return data as Alteracao[]
  }, [a.id, a.atualizado_em])
  if (!dados?.length) return null
  return (
    <section className="cartao space-y-3">
      <h2>Histórico de alterações</h2>
      {dados.map((h) => (
        <div key={h.id} className="border-t border-linha pt-2 text-[15px]">
          <p className="text-suave">{dataHora(h.em)}, {h.autor_nome ?? 'sistema'}</p>
          {Object.keys(NOMES).filter((k) => h.antes?.[k] !== h.depois?.[k]).map((k) => <p key={k}><b>{NOMES[k]}:</b> {h.antes?.[k] ? <><s className="text-suave">{String(h.antes[k])}</s> </> : null}{String(h.depois?.[k] ?? '')}</p>)}
        </div>
      ))}
    </section>
  )
}
