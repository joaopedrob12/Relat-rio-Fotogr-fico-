// Gestão de usuários. Só um administrador ativo pode chamar.
import { admin, cors, json } from '../_shared/base.ts'

const PAPEIS = ['administrador', 'supervisor', 'colaborador']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: { user } } = await admin.auth.getUser(token)
    if (!user) return json({ erro: 'Entre novamente.' }, 401)
    const { data: eu } = await admin.from('perfis').select('nome, papel, ativo').eq('id', user.id).single()
    if (!eu?.ativo || eu.papel !== 'administrador') return json({ erro: 'Apenas administradores.' }, 403)

    const c = await req.json()
    const auditar = (acao: string, id: string, depois: unknown) =>
      admin.from('historico').insert({ tabela: 'perfis', registro_id: id, acao, autor_id: user.id, autor_nome: eu.nome, depois })
    const senhaFraca = (s: unknown) => typeof s !== 'string' || s.length < 8

    if (c.acao === 'criar') {
      const nome = String(c.nome ?? '').trim()
      if (nome.length < 2) return json({ erro: 'Informe o nome.' }, 400)
      if (!PAPEIS.includes(c.papel)) return json({ erro: 'Nível de acesso inválido.' }, 400)
      if (senhaFraca(c.senha)) return json({ erro: 'A senha precisa de pelo menos 8 caracteres.' }, 400)
      const { data, error } = await admin.auth.admin.createUser({
        email: String(c.login ?? '').trim().toLowerCase(), password: c.senha, email_confirm: true,
        user_metadata: { nome },
      })
      if (error) {
        const repetido = /already|registered|exists/i.test(error.message)
        return json({ erro: repetido ? 'Já existe um usuário com esse login.' : 'Login inválido. Use letras, números e ponto, ou um e-mail.' }, 400)
      }
      // O perfil nasce inativo (gatilho no banco); aqui recebe o papel e é ativado.
      const { error: e2 } = await admin.from('perfis').update({ papel: c.papel, ativo: true, trocar_senha: true }).eq('id', data.user.id)
      if (e2) return json({ erro: 'Usuário criado, mas ficou desativado. Ative-o na lista.' }, 500)
      await auditar('CRIADO', data.user.id, { nome, papel: c.papel })
      return json({ id: data.user.id })
    }

    if (c.acao === 'atualizar') {
      const nome = String(c.nome ?? '').trim()
      if (nome.length < 2 || !PAPEIS.includes(c.papel) || typeof c.ativo !== 'boolean') return json({ erro: 'Dados inválidos.' }, 400)
      const { data, error } = await admin.from('perfis').update({ nome, papel: c.papel, ativo: c.ativo }).eq('id', c.id).select('id')
      if (error) return json({ erro: error.message }, 400)
      if (!data.length) return json({ erro: 'Usuário não encontrado.' }, 404)
      const { error: e2 } = await admin.auth.admin.updateUserById(c.id, { ban_duration: c.ativo ? 'none' : '876000h' })
      if (e2) return json({ erro: 'Perfil salvo, mas o bloqueio de login falhou. Tente de novo.' }, 500)
      await auditar('ALTERADO', c.id, { nome, papel: c.papel, ativo: c.ativo })
      return json({ ok: true })
    }

    if (c.acao === 'redefinir_senha') {
      if (senhaFraca(c.senha)) return json({ erro: 'A senha precisa de pelo menos 8 caracteres.' }, 400)
      const { error } = await admin.auth.admin.updateUserById(c.id, { password: c.senha })
      if (error) return json({ erro: 'Não foi possível redefinir a senha.' }, 400)
      const { error: e2 } = await admin.from('perfis').update({ trocar_senha: true }).eq('id', c.id)
      if (e2) return json({ erro: 'Senha trocada, mas o aviso de troca no próximo acesso falhou.' }, 500)
      await auditar('SENHA_REDEFINIDA', c.id, null)
      return json({ ok: true })
    }
    return json({ erro: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error(e)
    return json({ erro: 'Falha no servidor.' }, 500)
  }
})
