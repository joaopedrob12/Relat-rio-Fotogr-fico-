import { strToU8, zip, type AsyncZippable } from 'fflate'
import { arquivoDaFoto, buscarPeriodo } from './dados'
import { comFotos, doPeriodo, lerMeta, pendentes } from './banco'
import { dataHora } from './datas'
import { sb } from './supabase'
import { paginar } from './sync'
import type { AtividadeComFotos } from './tipos'

const csv = (l: AtividadeComFotos[]) => {
  // Aspas em tudo e apóstrofo antes de = + - @: impede que o Excel execute texto como fórmula.
  const c = (v: unknown) => `"${String(v ?? '').replace(/^([=+\-@\t])/, "'$1").replaceAll('"', '""')}"`
  const cab = ['OS', 'Data e hora', 'Colaborador', 'Disciplina', 'Setor', 'Local', 'Descrição', 'Situação', 'Observações', 'Fotos']
  return '\ufeff' + [cab, ...l.map((a) => [a.numero_os, dataHora(a.executado_em), a.colaborador_nome, a.disciplina, a.setor, a.local, a.descricao, a.situacao, a.observacoes, a.fotos.length])]
    .map((r) => r.map(c).join(';')).join('\r\n')
}

async function compactar(lista: AtividadeComFotos[], extra: Record<string, unknown>, andamento?: (n: number, total: number) => void) {
  const z: AsyncZippable = { 'registros.csv': strToU8(csv(lista)), 'dados.json': strToU8(JSON.stringify({ gerado_em: new Date().toISOString(), atividades: lista, ...extra }, null, 1)) }
  const fotos = lista.flatMap((a) => a.fotos.filter((f) => !f.removida_em).map((f) => ({ a, f })))
  let faltando = 0, n = 0
  for (const { a, f } of fotos) {
    try {
      const os = a.numero_os.replace(/[^\w-]/g, '_')
      z[`fotos/${a.dia}/OS-${os}/${f.momento}-${f.id}.jpg`] = [new Uint8Array(await (await arquivoDaFoto(f)).arrayBuffer()), { level: 0 }]
    } catch { faltando++ }
    andamento?.(++n, fotos.length)
  }
  const blob = await new Promise<Blob>((ok, falha) => zip(z, (e, d) => e ? falha(e) : ok(new Blob([d as BlobPart], { type: 'application/zip' }))))
  return { blob, faltando, registros: lista.length }
}

/** Cópia do que ainda não foi enviado: proteção extra contra perda. */
export const copiaPendentes = async () => compactar(await comFotos(await pendentes()), {})

export async function backupPeriodo(de: string, ate: string, andamento: (n: number, total: number) => void) {
  await buscarPeriodo(de, ate)
  const historico: unknown[] = []
  await paginar((i, f) => sb.from('historico').select('*').gte('em', de + 'T00:00:00-03:00').lte('em', ate + 'T23:59:59.999-03:00').order('id').range(i, f), async (l) => { historico.push(...l) })
  const lista = (await comFotos(await doPeriodo(de, ate))).filter((a) => a.envio === 'sincronizado')
  return compactar(lista, { historico, perfis: await lerMeta('perfis'), config: await lerMeta('config'), disciplinas: await lerMeta('disciplinas'), setores: await lerMeta('setores') }, andamento)
}
