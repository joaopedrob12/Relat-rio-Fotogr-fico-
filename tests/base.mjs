// Apoio aos testes. Usa apenas o Supabase LOCAL (npx supabase start); chaves padrão públicas do ambiente local.
import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
export const URL_API = 'http://127.0.0.1:54321'
const st = JSON.parse(execSync('npx supabase status -o json 2>/dev/null', { env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } }).toString().match(/\{[\s\S]*\}/)[0])
export const CHAVE = st.PUBLISHABLE_KEY
export const servico = createClient(URL_API, st.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
export const SENHA = 'Senha-de-teste-1'
export const DOM = '@usuarios.hrto.local'
export const novo = () => createClient(URL_API, CHAVE, { auth: { persistSession: false, autoRefreshToken: false } })
export async function entrar(login, senha = SENHA) {
  const c = novo()
  const { data, error } = await c.auth.signInWithPassword({ email: login + DOM, password: senha })
  if (error) throw error
  c.uid = data.user.id
  return c
}
// Primeiro usuário criado vira administrador; os demais são criados por ele, como na vida real.
export async function preparar() {
  const { count } = await servico.from('perfis').select('id', { count: 'exact', head: true })
  if (!count) {
    const { error } = await servico.auth.admin.createUser({ email: 'admin' + DOM, password: SENHA, email_confirm: true, user_metadata: { nome: 'Ana Administradora' } })
    if (error) throw error
  }
  const adm = await entrar('admin')
  await adm.rpc('confirmar_primeiro_acesso')
  for (const [login, nome, papel] of [['sup', 'Sérgio Supervisor', 'supervisor'], ['joao', 'João Eletricista', 'colaborador'], ['maria', 'Maria Encanadora', 'colaborador']]) {
    const { data } = await adm.from('perfis').select('id').eq('login', login + DOM)
    if (!data.length) {
      const r = await adm.functions.invoke('usuarios', { body: { acao: 'criar', nome, login: login + DOM, papel, senha: SENHA } })
      if (r.error) throw new Error(await r.error.context.text())
    }
    await (await entrar(login)).rpc('confirmar_primeiro_acesso')
  }
  return adm
}
export const atividade = (uid, extra = {}) => ({
  id: crypto.randomUUID(), numero_os: 'os-' + Math.floor(Math.random() * 1e6), colaborador_id: uid, colaborador_nome: 'x', dia: '2000-01-01',
  executado_em: new Date().toISOString(), disciplina: 'Elétrica', setor: 'UTI adulto', local: 'Leito 3', descricao: 'Troca de tomada', situacao: 'Concluído', ...extra })
