export const SITUACOES = ['Em andamento', 'Concluído', 'Pendente', 'Aguardando material', 'Aguardando empresa terceirizada', 'Aguardando autorização', 'Interrompido'] as const
export type Situacao = (typeof SITUACOES)[number]
export const MOMENTOS = ['ANTES', 'DURANTE', 'DEPOIS'] as const
export type Momento = (typeof MOMENTOS)[number]
export type Papel = 'administrador' | 'supervisor' | 'colaborador'
export const NOME_PAPEL: Record<Papel, string> = { administrador: 'Administrador', supervisor: 'Supervisor', colaborador: 'Colaborador' }

/** Estado de envio gravado no aparelho. "Sincronizando" existe só em memória, para nunca ficar preso após um fechamento. */
export type Envio = 'pendente' | 'erro' | 'sincronizado'

export interface Atividade {
  id: string; numero_os: string; colaborador_id: string; colaborador_nome: string
  executado_em: string; dia: string; disciplina: string; setor: string; local: string
  descricao: string; situacao: Situacao; observacoes: string; fotos_previstas: number
  horario_ajustado?: boolean; recebido_em?: string; atualizado_em?: string
  envio: Envio; erro?: string; tentativas?: number; proxima?: number
}
export interface Foto {
  id: string; atividade_id: string; momento: Momento; caminho: string
  bytes: number; largura: number; altura: number; ordem: number
  criado_por?: string; removida_em?: string | null; motivo_remocao?: string | null
  envio: Envio
}
export interface Perfil {
  id: string; nome: string; login: string; papel: Papel; ativo: boolean
  trocar_senha: boolean; aceite_privacidade_em: string | null
}
export interface Item { nome: string; ordem: number; ativo: boolean }
export interface Config { instituicao: string; departamento: string; observacao_relatorio: string }
export const CONFIG_PADRAO: Config = { instituicao: 'Hospital Regional de Teófilo Otoni', departamento: 'Setor de Manutenção Predial', observacao_relatorio: '' }
export interface Rascunho {
  numero_os: string; disciplina: string; setor: string; outroSetor: string; local: string
  descricao: string; situacao: Situacao | ''; observacoes: string
  fotos: { id: string; momento: Momento; bytes: number; largura: number; altura: number }[]
}
export type AtividadeComFotos = Atividade & { fotos: Foto[] }
