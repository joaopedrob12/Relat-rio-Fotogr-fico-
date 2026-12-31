-- Relatório Fotográfico de Manutenção Predial – estrutura, segurança e auditoria
-- Regra geral: nada é liberado para "anon"; "authenticated" só enxerga dados se o perfil estiver ATIVO.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create type public.papel_usuario as enum ('administrador', 'supervisor', 'colaborador');
create type public.situacao_servico as enum (
  'Em andamento', 'Concluído', 'Pendente', 'Aguardando material',
  'Aguardando empresa terceirizada', 'Aguardando autorização', 'Interrompido');
create type public.momento_foto as enum ('ANTES', 'DURANTE', 'DEPOIS');

-- ───────────── Tabelas ─────────────
create table public.perfis (
  id uuid primary key references auth.users (id) on delete restrict,
  nome text not null check (char_length(btrim(nome)) between 2 and 120),
  login text not null unique,
  papel public.papel_usuario not null default 'colaborador',
  ativo boolean not null default false,
  trocar_senha boolean not null default false,
  aceite_privacidade_em timestamptz,
  criado_em timestamptz not null default now()
);

create table public.disciplinas (
  nome text primary key check (char_length(btrim(nome)) between 2 and 80),
  ordem int not null default 100,
  ativo boolean not null default true
);

create table public.setores (
  nome text primary key check (char_length(btrim(nome)) between 2 and 80),
  ordem int not null default 100,
  ativo boolean not null default true
);

create table public.configuracoes (
  id boolean primary key default true check (id),
  instituicao text not null default 'Hospital Regional de Teófilo Otoni',
  departamento text not null default 'Setor de Manutenção Predial',
  observacao_relatorio text not null default ''
);

create table public.atividades (
  id uuid primary key,                       -- gerado no aparelho: reenviar nunca duplica
  numero_os text not null check (char_length(btrim(numero_os)) between 1 and 40),
  colaborador_id uuid not null references public.perfis (id),
  colaborador_nome text not null,
  executado_em timestamptz not null,         -- horário do aparelho no momento do registro
  dia date not null,                         -- dia do relatório (America/Sao_Paulo)
  disciplina text not null references public.disciplinas (nome),
  setor text not null check (char_length(btrim(setor)) between 2 and 80),
  local text not null check (char_length(btrim(local)) between 1 and 160),
  descricao text not null check (char_length(btrim(descricao)) between 3 and 4000),
  situacao public.situacao_servico not null,
  observacoes text not null default '' check (char_length(observacoes) <= 4000),
  fotos_previstas int not null default 0 check (fotos_previstas between 0 and 60),
  horario_ajustado boolean not null default false, -- relógio do aparelho estava adiantado
  recebido_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index atividades_dia on public.atividades (dia, executado_em);
create index atividades_os on public.atividades (numero_os, executado_em);
create index atividades_atualizado on public.atividades (atualizado_em, id);
create index atividades_colaborador on public.atividades (colaborador_id);

create table public.fotos (
  id uuid primary key,
  atividade_id uuid not null references public.atividades (id),
  momento public.momento_foto not null,
  caminho text not null unique,
  bytes int not null check (bytes > 0),
  largura int not null,
  altura int not null,
  ordem int not null default 0,
  criado_por uuid not null references public.perfis (id),
  recebido_em timestamptz not null default now(),
  removida_em timestamptz,
  motivo_remocao text
);
create index fotos_atividade on public.fotos (atividade_id, ordem);

create table public.links_relatorio (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'), -- só o resumo; o link não é recuperável
  dia date not null,
  criado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  revogado_em timestamptz,
  acessos int not null default 0,
  ultimo_acesso_em timestamptz,
  check (expira_em <= criado_em + interval '91 days')
);

create table public.historico (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id text not null,
  acao text not null,
  autor_id uuid,
  autor_nome text,
  antes jsonb,
  depois jsonb,
  em timestamptz not null default now()
);
create index historico_registro on public.historico (tabela, registro_id, em);

-- Situação atual de cada OS (último registro)
create view public.os_atual with (security_invoker = true) as
  select distinct on (numero_os) id, numero_os, situacao, dia, executado_em, colaborador_nome, disciplina, setor, local, descricao
  from public.atividades order by numero_os, executado_em desc, recebido_em desc;

-- Resumo de cada relatório diário
create view public.relatorios_dias with (security_invoker = true) as
  select dia, count(*)::int registros, count(distinct numero_os)::int ordens,
    (count(*) filter (where situacao = 'Concluído'))::int concluidos, count(distinct colaborador_id)::int colaboradores
  from public.atividades group by dia;

-- ───────────── Funções de apoio ─────────────
create function private.papel_atual() returns public.papel_usuario
language sql stable security definer set search_path = '' as $$
  select papel from public.perfis where id = (select auth.uid()) and ativo
$$;

create function private.novo_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare primeiro boolean;
begin
  -- Serializa para que só exista um "primeiro usuário"
  perform pg_advisory_xact_lock(hashtext('perfis_primeiro_usuario'));
  select not exists (select 1 from public.perfis) into primeiro;
  -- O primeiro é o administrador. Os demais entram INATIVOS; a função "usuarios" define o papel e ativa.
  insert into public.perfis (id, nome, login, papel, ativo)
  values (new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nome'), ''), case when primeiro then 'Administrador' else 'Usuário ' || left(new.id::text, 8) end),
    coalesce(new.email, new.id::text),
    case when primeiro then 'administrador'::public.papel_usuario else 'colaborador' end,
    primeiro);
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users for each row execute function private.novo_usuario();

create function private.proteger_ultimo_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.papel = 'administrador' and old.ativo and not (new.papel = 'administrador' and new.ativo) then
    perform pg_advisory_xact_lock(hashtext('perfis_ultimo_admin'));
    if not exists (select 1 from public.perfis where papel = 'administrador' and ativo and id <> old.id) then
      raise exception 'O sistema precisa de pelo menos um administrador ativo.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger ultimo_admin before update on public.perfis for each row execute function private.proteger_ultimo_admin();

create function private.preparar_atividade() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.numero_os := upper(btrim(new.numero_os));
  if tg_op = 'INSERT' then
    -- Autor e recebimento são definidos pelo servidor, não pelo aparelho
    if auth.uid() is not null then new.colaborador_id := auth.uid(); end if;
    select nome into new.colaborador_nome from public.perfis where id = new.colaborador_id;
    new.recebido_em := now();
    new.horario_ajustado := false;
    if new.executado_em > now() + interval '5 minutes' then
      new.executado_em := now(); new.horario_ajustado := true;
    end if;
  else
    new.id := old.id; new.colaborador_id := old.colaborador_id; new.colaborador_nome := old.colaborador_nome;
    new.executado_em := old.executado_em; new.recebido_em := old.recebido_em;
    new.horario_ajustado := old.horario_ajustado; new.fotos_previstas := old.fotos_previstas;
  end if;
  new.dia := (new.executado_em at time zone 'America/Sao_Paulo')::date;
  new.atualizado_em := clock_timestamp();
  return new;
end $$;
create trigger preparar before insert or update on public.atividades for each row execute function private.preparar_atividade();

-- Uma foto só é confirmada se o arquivo já estiver no Storage, com o mesmo tamanho.
create function private.conferir_foto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.criado_por := coalesce(auth.uid(), new.criado_por);
  new.recebido_em := now();
  if not exists (select 1 from storage.objects o where o.bucket_id = 'fotos' and o.name = new.caminho
                 and (o.metadata ->> 'size')::bigint = new.bytes) then
    raise exception 'Arquivo da foto não encontrado no servidor.' using errcode = '23503';
  end if;
  return new;
end $$;
create trigger conferir before insert on public.fotos for each row execute function private.conferir_foto();

-- Mudança em foto "toca" a atividade, para todos os aparelhos baixarem a novidade.
create function private.tocar_atividade() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.atividades set atualizado_em = now() where id = new.atividade_id;
  return null;
end $$;
create trigger tocar after insert or update on public.fotos for each row execute function private.tocar_atividade();

create function private.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a jsonb; d jsonb; chave text;
begin
  if tg_op <> 'INSERT' then a := to_jsonb(old) - 'atualizado_em' - 'token_hash' - 'acessos' - 'ultimo_acesso_em'; end if;
  if tg_op <> 'DELETE' then d := to_jsonb(new) - 'atualizado_em' - 'token_hash' - 'acessos' - 'ultimo_acesso_em'; end if;
  if tg_op = 'UPDATE' and a = d then return null; end if;
  chave := coalesce(d, a) ->> case when tg_table_name in ('disciplinas', 'setores') then 'nome' else 'id' end;
  insert into public.historico (tabela, registro_id, acao, autor_id, autor_nome, antes, depois)
  values (tg_table_name, chave, tg_op, auth.uid(), (select nome from public.perfis where id = auth.uid()), a, d);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['perfis','disciplinas','setores','configuracoes','atividades','fotos','links_relatorio'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function private.auditar()', t);
  end loop;
end $$;

-- Primeiro acesso: ciência do aviso de privacidade e fim da senha provisória
create function public.confirmar_primeiro_acesso() returns void
language sql security definer set search_path = '' as $$
  update public.perfis set trocar_senha = false, aceite_privacidade_em = coalesce(aceite_privacidade_em, now())
  where id = auth.uid() and ativo
$$;

-- ───────────── Permissões e RLS ─────────────
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon;
revoke all on all functions in schema private from public, anon;
grant execute on function private.papel_atual() to authenticated;
grant execute on function public.confirmar_primeiro_acesso() to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter table public.perfis enable row level security;
alter table public.disciplinas enable row level security;
alter table public.setores enable row level security;
alter table public.configuracoes enable row level security;
alter table public.atividades enable row level security;
alter table public.fotos enable row level security;
alter table public.links_relatorio enable row level security;
alter table public.historico enable row level security;

grant select on public.perfis, public.disciplinas, public.setores, public.configuracoes, public.atividades,
  public.fotos, public.historico, public.os_atual, public.relatorios_dias to authenticated;
grant select (id, dia, criado_por, criado_em, expira_em, revogado_em, acessos, ultimo_acesso_em) on public.links_relatorio to authenticated;
grant insert on public.disciplinas, public.setores to authenticated;
grant update (ordem, ativo) on public.disciplinas, public.setores to authenticated;
grant update (instituicao, departamento, observacao_relatorio) on public.configuracoes to authenticated;
grant insert (id, numero_os, colaborador_id, colaborador_nome, executado_em, dia, disciplina, setor, local, descricao, situacao, observacoes, fotos_previstas)
  on public.atividades to authenticated;
grant update (numero_os, disciplina, setor, local, descricao, situacao, observacoes) on public.atividades to authenticated;
grant insert (id, atividade_id, momento, caminho, bytes, largura, altura, ordem, criado_por) on public.fotos to authenticated;
grant update (momento, removida_em, motivo_remocao) on public.fotos to authenticated;
grant insert (token_hash, dia, expira_em) on public.links_relatorio to authenticated;
grant update (revogado_em) on public.links_relatorio to authenticated;
-- Ninguém recebe DELETE: registros anteriores não são apagados.

create policy perfis_ver on public.perfis for select to authenticated
  using (id = (select auth.uid()) or (select private.papel_atual()) is not null);
-- perfis só são alterados pela função "usuarios" (administrador) ou por confirmar_primeiro_acesso().

create policy disciplinas_ver on public.disciplinas for select to authenticated using ((select private.papel_atual()) is not null);
create policy disciplinas_criar on public.disciplinas for insert to authenticated with check ((select private.papel_atual()) = 'administrador');
create policy disciplinas_editar on public.disciplinas for update to authenticated using ((select private.papel_atual()) = 'administrador');
create policy setores_ver on public.setores for select to authenticated using ((select private.papel_atual()) is not null);
create policy setores_criar on public.setores for insert to authenticated with check ((select private.papel_atual()) = 'administrador');
create policy setores_editar on public.setores for update to authenticated using ((select private.papel_atual()) = 'administrador');
create policy config_ver on public.configuracoes for select to authenticated using ((select private.papel_atual()) is not null);
create policy config_editar on public.configuracoes for update to authenticated using ((select private.papel_atual()) = 'administrador');

create policy atividades_ver on public.atividades for select to authenticated using ((select private.papel_atual()) is not null);
create policy atividades_registrar on public.atividades for insert to authenticated
  with check (colaborador_id = (select auth.uid()) and (select private.papel_atual()) in ('colaborador', 'administrador'));
create policy atividades_editar on public.atividades for update to authenticated using ((select private.papel_atual()) = 'administrador');

create policy fotos_ver on public.fotos for select to authenticated using ((select private.papel_atual()) is not null);
create policy fotos_anexar on public.fotos for insert to authenticated
  with check (criado_por = (select auth.uid()) and (select private.papel_atual()) in ('colaborador', 'administrador')
    and caminho = (select auth.uid())::text || '/' || atividade_id::text || '/' || id::text || '.jpg'
    and exists (select 1 from public.atividades a where a.id = atividade_id and a.colaborador_id = (select auth.uid())));
create policy fotos_editar on public.fotos for update to authenticated using ((select private.papel_atual()) = 'administrador');

create policy links_ver on public.links_relatorio for select to authenticated using ((select private.papel_atual()) in ('administrador', 'supervisor'));
create policy links_criar on public.links_relatorio for insert to authenticated
  with check (criado_por = (select auth.uid()) and (select private.papel_atual()) in ('administrador', 'supervisor'));
create policy links_revogar on public.links_relatorio for update to authenticated using ((select private.papel_atual()) in ('administrador', 'supervisor'))
  with check (revogado_em is not null);

create policy historico_ver on public.historico for select to authenticated using ((select private.papel_atual()) = 'administrador'
  or ((select private.papel_atual()) = 'supervisor' and tabela in ('atividades', 'fotos')));

-- ───────────── Storage (privado) ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 10485760, array['image/jpeg']) on conflict (id) do nothing;

create policy fotos_arquivo_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (select private.papel_atual()) is not null);
create policy fotos_arquivo_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.papel_atual()) in ('colaborador', 'administrador'));
-- Só o administrador apaga arquivo, para atender pedido de remoção (LGPD); a linha em "fotos" permanece com o motivo.
create policy fotos_arquivo_remover on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (select private.papel_atual()) = 'administrador');

-- ───────────── Realtime ─────────────
alter publication supabase_realtime add table public.atividades;

-- ───────────── Dados iniciais ─────────────
insert into public.configuracoes default values;
insert into public.disciplinas (nome, ordem)
select n, o * 10 from unnest(array['Elétrica','Hidráulica','Gases medicinais','Gás GLP','Climatização','Chiller','Mini Chiller',
  'Fancoil e fancoletes','Automação','Grupo gerador','Elevadores','SDAI','Cabeamento estruturado','Infraestrutura predial',
  'Alvenaria','Pintura','Marcenaria','Serralheria','Outros']) with ordinality as t(n, o);
-- Lista inicial típica de hospital; o administrador ajusta em Configurações.
insert into public.setores (nome, ordem)
select n, o * 10 from unnest(array['Pronto-socorro','Centro cirúrgico','UTI adulto','UTI neonatal','Maternidade','Pediatria',
  'Enfermarias','Ambulatório','Diagnóstico por imagem','Laboratório','Farmácia','CME','Nutrição e cozinha','Lavanderia',
  'Almoxarifado','Administração','Casa de máquinas','Subestação e geradores','Central de gases','Área externa']) with ordinality as t(n, o);
