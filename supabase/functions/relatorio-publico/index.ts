// Entrega o relatório de UM dia a quem tem um link válido (não expirado, não revogado).
import { admin, cors, json } from '../_shared/base.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { token } = await req.json()
    if (typeof token !== 'string' || token.length < 32 || token.length > 100) return json({ erro: 'Link inválido.' }, 404)
    const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    const hash = [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('')
    const { data: link } = await admin.from('links_relatorio').select('*').eq('token_hash', hash).maybeSingle()
    if (!link || link.revogado_em || new Date(link.expira_em) < new Date()) {
      return json({ erro: 'Este link não é válido, expirou ou foi cancelado.' }, 404)
    }
    const { data: config } = await admin.from('configuracoes').select('instituicao, departamento, observacao_relatorio').single()
    const atividades = []
    for (let i = 0; ; i += 500) {
      const { data, error } = await admin.from('atividades')
        .select('id, numero_os, colaborador_nome, executado_em, dia, disciplina, setor, local, descricao, situacao, observacoes, fotos_previstas, fotos(id, momento, caminho, largura, altura, ordem, removida_em)')
        .eq('dia', link.dia).order('executado_em').order('id').range(i, i + 499)
      if (error) throw error
      atividades.push(...data)
      if (data.length < 500) break
    }
    const fotos = atividades.flatMap((a) => a.fotos).filter((f) => !f.removida_em)
    const urls: Record<string, string> = {}
    for (let i = 0; i < fotos.length; i += 200) {
      const { data, error } = await admin.storage.from('fotos').createSignedUrls(fotos.slice(i, i + 200).map((f) => f.caminho), 3600)
      if (error) throw error
      data.forEach((d, j) => { if (d.signedUrl) urls[fotos[i + j].id] = new URL(d.signedUrl).pathname + new URL(d.signedUrl).search })
    }
    await admin.from('links_relatorio').update({ acessos: link.acessos + 1, ultimo_acesso_em: new Date().toISOString() }).eq('id', link.id)
    return json({ dia: link.dia, expira_em: link.expira_em, config, atividades, urls })
  } catch (e) {
    console.error(e)
    return json({ erro: 'Falha no servidor.' }, 500)
  }
})
