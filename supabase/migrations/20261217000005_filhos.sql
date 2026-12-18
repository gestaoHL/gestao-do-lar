-- Filhos: agenda, escola, atividades, logística, materiais e custos.
-- Valores ficam só em custos_filhos e em Contas: quem não tem permissão financeira não os alcança.

create table public.filhos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  nascimento date,
  escola text check (length(escola) <= 120),
  turma text check (length(turma) <= 60),
  turno text check (turno in ('manha', 'tarde', 'integral', 'noite')),
  responsaveis text check (length(responsaveis) <= 300),
  cor text not null default '#2f6b57' check (cor ~ '^#[0-9a-fA-F]{6}$')
);

create table public.filhos_atribuidos (
  usuario_id uuid not null references public.perfis on delete cascade,
  filho_id uuid not null references public.filhos on delete cascade,
  primary key (usuario_id, filho_id)
);

create table public.ficha_emergencia (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null unique references public.filhos on delete cascade,
  contatos text check (length(contatos) <= 1000),
  alergias text check (length(alergias) <= 1000),
  plano_saude text check (length(plano_saude) <= 300),
  observacoes text check (length(observacoes) <= 1000)
);

create table public.compromissos (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  tipo text not null check (tipo in ('aula', 'prova', 'tarefa', 'reuniao', 'evento', 'atividade')),
  titulo text not null check (length(trim(titulo)) between 1 and 160),
  data date not null,
  hora_inicio time,
  hora_fim time,
  repete_semanal boolean not null default false,
  ate date,
  local text check (length(local) <= 160),
  leva text check (length(leva) <= 120),
  busca text check (length(busca) <= 120),
  check (hora_fim is null or hora_fim > hora_inicio)
);

create table public.compromisso_excecoes (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  compromisso_id uuid not null references public.compromissos on delete cascade,
  data date not null,
  cancelado boolean not null default true,
  hora_inicio time,
  hora_fim time,
  unique (compromisso_id, data)
);

create table public.recessos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 1 and 120),
  inicio date not null,
  fim date not null check (fim >= inicio)
);

create table public.itens_escolares (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  tipo text not null check (tipo in ('ano_letivo', 'grade', 'professor', 'comunicado', 'autorizacao')),
  titulo text not null check (length(titulo) between 1 and 160),
  detalhe text check (length(detalhe) <= 2000),
  prazo date,
  concluido boolean not null default false
);

create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  tipo text not null default 'tarefa' check (tipo in ('tarefa', 'prova')),
  disciplina text check (length(disciplina) <= 80),
  descricao text not null check (length(descricao) between 1 and 2000),
  entrega date not null,
  plano_estudo text check (length(plano_estudo) <= 2000),
  concluido boolean not null default false,
  anexo text
);

-- Serve da educação infantil (parecer) ao ensino médio (nota).
create table public.acompanhamentos (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  periodo text not null check (length(periodo) between 1 and 60),
  area text check (length(area) <= 80),
  nota text check (length(nota) <= 20),
  parecer text check (length(parecer) <= 4000)
);

create table public.atividades (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  modalidade text not null check (length(modalidade) between 1 and 80),
  local text check (length(local) <= 160),
  professor text check (length(professor) <= 120),
  inicio date,
  fim date,
  material text check (length(material) <= 500),
  apresentacoes text check (length(apresentacoes) <= 1000)
);

create table public.presencas (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  atividade_id uuid not null references public.atividades on delete cascade,
  data date not null,
  presente boolean not null default true,
  unique (atividade_id, data)
);

create table public.autorizados_buscar (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  nome text not null check (length(nome) between 1 and 120),
  relacao text check (length(relacao) <= 80),
  contato text check (length(contato) <= 80)
);

create table public.materiais (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos on delete cascade,
  ano int not null check (ano between 2000 and 2100),
  item text not null check (length(item) between 1 and 160),
  comprado boolean not null default false
);

create table public.custos_filhos (
  id uuid primary key default gen_random_uuid(),
  filho_id uuid not null references public.filhos,
  tipo text not null check (tipo in ('matricula', 'mensalidade', 'material', 'atividade', 'transporte', 'evento', 'outro')),
  lancamento_id uuid not null unique references public.lancamentos
);

-- Escopo: cuidador só vê filhos atribuídos; os demais veem todos, salvo se tiverem atribuição.
create function privado.ve_filho(filho uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p where p.id = auth.uid() and (
    p.papel = 'administrador'
    or exists (select 1 from public.filhos_atribuidos a where a.usuario_id = p.id and a.filho_id = filho)
    or (p.papel <> 'cuidador' and not exists (select 1 from public.filhos_atribuidos a where a.usuario_id = p.id))));
$$;
create function privado.pode_filho(ferramenta text, acao text, filho uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.tem_permissao(ferramenta, acao) and privado.ve_filho(filho);
$$;
create function privado.ve_algum_filhos() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(bool_or(privado.tem_permissao(id, 'ver')), false) from public.ferramentas where modulo_id = 'filhos';
$$;
grant execute on function privado.ve_filho(uuid), privado.pode_filho(text, text, uuid), privado.ve_algum_filhos() to authenticated;

create function public.lancar_custo(filho uuid, tipo text, descricao text, valor numeric, vencimento date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  conta uuid;
  nome_filho text;
begin
  if not coalesce(privado.pode_filho('filhos.custos', 'criar', filho), false) then
    raise exception 'Sem permissão para lançar custos.' using errcode = '42501';
  end if;
  select nome into nome_filho from public.filhos where id = filho;
  insert into public.lancamentos (tipo, descricao, favorecido, valor, competencia, vencimento)
  values ('despesa', descricao || ' - ' || nome_filho, null, valor, date_trunc('month', vencimento)::date, vencimento)
  returning id into conta;
  insert into public.custos_filhos (filho_id, tipo, lancamento_id) values (filho, tipo, conta);
  return conta;
end;
$$;

create function public.custos_dos_filhos() returns table
  (filho uuid, tipo text, descricao text, valor numeric, vencimento date, pago numeric, lancamento uuid)
language sql stable security definer set search_path = '' as $$
  select c.filho_id, c.tipo, l.descricao, l.valor, l.vencimento,
    coalesce((select sum(b.valor) from public.baixas b where b.lancamento_id = l.id and b.excluido_em is null), 0), l.id
  from public.custos_filhos c join public.lancamentos l on l.id = c.lancamento_id
  where l.excluido_em is null and not l.cancelado and privado.pode_filho('filhos.custos', 'ver', c.filho_id)
  order by l.vencimento desc;
$$;
revoke execute on function public.lancar_custo(uuid, text, text, numeric, date), public.custos_dos_filhos() from public, anon;
grant execute on function public.lancar_custo(uuid, text, text, numeric, date), public.custos_dos_filhos() to authenticated;

-- RLS, grants e auditoria ---------------------------------------------------

do $$
declare
  r record;
begin
  for r in select * from (values
    ('ficha_emergencia', 'filhos.emergencia'), ('compromissos', 'filhos.agenda'),
    ('compromisso_excecoes', 'filhos.agenda'), ('itens_escolares', 'filhos.escola'), ('tarefas', 'filhos.tarefas'),
    ('acompanhamentos', 'filhos.pedagogico'), ('atividades', 'filhos.atividades'), ('presencas', 'filhos.atividades'),
    ('autorizados_buscar', 'filhos.transporte'), ('materiais', 'filhos.materiais')) as t(tabela, ferramenta)
  loop
    execute format('alter table public.%I enable row level security', r.tabela);
    execute format('revoke all on public.%I from anon, authenticated', r.tabela);
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.tabela);
    execute format('create policy ler on public.%I for select to authenticated using (privado.pode_filho(%L, ''ver'', filho_id))', r.tabela, r.ferramenta);
    execute format('create policy incluir on public.%I for insert to authenticated with check (privado.pode_filho(%L, ''criar'', filho_id))', r.tabela, r.ferramenta);
    execute format('create policy alterar on public.%I for update to authenticated using (privado.pode_filho(%L, ''editar'', filho_id)) with check (privado.pode_filho(%L, ''editar'', filho_id))', r.tabela, r.ferramenta, r.ferramenta);
    execute format('create policy excluir on public.%I for delete to authenticated using (privado.pode_filho(%L, ''excluir'', filho_id))', r.tabela, r.ferramenta);
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function privado.auditar()', r.tabela);
  end loop;
  for r in select unnest(array['filhos', 'filhos_atribuidos', 'recessos', 'custos_filhos']) as tabela loop
    execute format('alter table public.%I enable row level security', r.tabela);
    execute format('revoke all on public.%I from anon, authenticated', r.tabela);
    execute format('grant select on public.%I to authenticated', r.tabela);
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function privado.auditar()', r.tabela);
  end loop;
end;
$$;

grant insert, update on public.filhos to authenticated;
grant insert, delete on public.filhos_atribuidos, public.recessos to authenticated;

create policy ler on public.filhos for select to authenticated
  using (privado.ve_algum_filhos() and privado.ve_filho(id));
create policy incluir on public.filhos for insert to authenticated
  with check (privado.tem_permissao('filhos.perfil', 'criar'));
create policy alterar on public.filhos for update to authenticated
  using (privado.pode_filho('filhos.perfil', 'editar', id)) with check (privado.tem_permissao('filhos.perfil', 'editar'));

-- A atribuição é do administrador.
create policy ler on public.filhos_atribuidos for select to authenticated
  using (privado.tem_permissao('adm.usuarios', 'ver'));
create policy incluir on public.filhos_atribuidos for insert to authenticated
  with check (usuario_id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'));
create policy excluir on public.filhos_atribuidos for delete to authenticated
  using (usuario_id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'));

create policy ler on public.recessos for select to authenticated using (privado.tem_permissao('filhos.agenda', 'ver'));
create policy incluir on public.recessos for insert to authenticated with check (privado.tem_permissao('filhos.agenda', 'criar'));
create policy excluir on public.recessos for delete to authenticated using (privado.tem_permissao('filhos.agenda', 'excluir'));

create policy ler on public.custos_filhos for select to authenticated
  using (privado.pode_filho('filhos.custos', 'ver', filho_id));

-- A exceção precisa ser do mesmo filho do compromisso.
create function privado.conferir_filho_relacionado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  dono uuid;
begin
  if tg_table_name = 'presencas' then
    select filho_id into dono from public.atividades where id = new.atividade_id;
  else
    select filho_id into dono from public.compromissos where id = new.compromisso_id;
  end if;
  if dono is distinct from new.filho_id then
    raise exception 'O registro não pertence a este filho.';
  end if;
  return new;
end;
$$;
create trigger conferir_filho before insert or update on public.presencas
  for each row execute function privado.conferir_filho_relacionado();
create trigger conferir_filho before insert or update on public.compromisso_excecoes
  for each row execute function privado.conferir_filho_relacionado();

-- Anexos de tarefas e escola: caminho começa pelo id do filho.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('filhos', 'filhos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

create function privado.pode_arquivo_filho(caminho text, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when split_part(caminho, '/', 1) ~ '^[0-9a-f-]{36}$'
    then privado.pode_filho('filhos.tarefas', acao, split_part(caminho, '/', 1)::uuid) else false end;
$$;
grant execute on function privado.pode_arquivo_filho(text, text) to authenticated;
create policy filhos_ler on storage.objects for select to authenticated
  using (bucket_id = 'filhos' and privado.pode_arquivo_filho(name, 'ver'));
create policy filhos_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'filhos' and privado.pode_arquivo_filho(name, 'criar'));
