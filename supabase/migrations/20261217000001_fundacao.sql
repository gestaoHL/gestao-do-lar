-- Fundação: perfis, permissões, sessão, configurações e auditoria.

-- Nada é liberado por padrão. Cada tabela e função recebe GRANT explícito.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

create schema privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated;

create table public.modulos (
  id text primary key,
  nome text not null,
  ordem int not null
);

create table public.ferramentas (
  id text primary key,
  modulo_id text not null references public.modulos,
  nome text not null
);

create table public.perfis (
  id uuid primary key references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  papel text not null check (papel in ('administrador', 'gestor', 'cuidador', 'prestador', 'consulta')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.permissoes (
  usuario_id uuid not null references public.perfis on delete cascade,
  ferramenta_id text not null references public.ferramentas,
  ver boolean not null default false,
  criar boolean not null default false,
  editar boolean not null default false,
  excluir boolean not null default false,
  aprovar boolean not null default false,
  primary key (usuario_id, ferramenta_id)
);

create table public.perfil_modelo_permissoes (
  papel text not null,
  ferramenta_id text not null references public.ferramentas,
  ver boolean not null default false,
  criar boolean not null default false,
  editar boolean not null default false,
  excluir boolean not null default false,
  aprovar boolean not null default false,
  primary key (papel, ferramenta_id)
);

create table public.configuracoes (
  chave text primary key,
  valor jsonb not null
);

create table public.auditoria (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  quem uuid,
  tabela text not null,
  registro text,
  operacao text not null,
  antes jsonb,
  depois jsonb
);

create table privado.atividade_sessao (
  sessao_id uuid primary key references auth.sessions on delete cascade,
  ultima_em timestamptz not null default now()
);

-- Funções de acesso ------------------------------------------------------

create function privado.limite_inatividade() returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (valor #>> '{}')::int from public.configuracoes where chave = 'sessao_inatividade_minutos'),
    30);
$$;

create function privado.sessao_valida() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from auth.sessions s
    left join privado.atividade_sessao a on a.sessao_id = s.id
    where s.id = (auth.jwt() ->> 'session_id')::uuid
      and s.user_id = auth.uid()
      and coalesce(a.ultima_em, s.created_at)
          > now() - make_interval(mins => privado.limite_inatividade())
  );
$$;

-- Ativo, com sessão válida e, se administrador, com duas etapas.
create function privado.usuario_ativo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis p
    where p.id = auth.uid()
      and p.ativo
      and (p.papel <> 'administrador' or auth.jwt() ->> 'aal' = 'aal2')
  ) and privado.sessao_valida();
$$;

create function privado.tem_permissao(ferramenta text, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.usuario_ativo() and exists (
    select 1
    from public.perfis p
    join public.ferramentas f on f.id = tem_permissao.ferramenta
    left join public.permissoes m on m.usuario_id = p.id and m.ferramenta_id = f.id
    where p.id = auth.uid()
      and (
        p.papel = 'administrador'
        or (f.modulo_id <> 'adm' and case acao
              when 'ver' then m.ver
              when 'criar' then m.criar
              when 'editar' then m.editar
              when 'excluir' then m.excluir
              when 'aprovar' then m.aprovar
            end)
      )
  );
$$;

grant execute on function privado.usuario_ativo() to authenticated;
grant execute on function privado.tem_permissao(text, text) to authenticated;

-- Chamada pela tela enquanto há uso. Não revive sessão vencida.
create function public.registrar_atividade() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.sessao_valida() then
    return false;
  end if;
  insert into privado.atividade_sessao (sessao_id)
  values ((auth.jwt() ->> 'session_id')::uuid)
  on conflict (sessao_id) do update set ultima_em = now();
  return true;
end;
$$;
revoke execute on function public.registrar_atividade() from public, anon;
grant execute on function public.registrar_atividade() to authenticated;

-- Regras de perfil -------------------------------------------------------

create function privado.proteger_ultimo_administrador() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.papel = 'administrador' and old.ativo
     and (tg_op = 'DELETE' or new.papel <> 'administrador' or not new.ativo) then
    perform pg_advisory_xact_lock(hashtext('ultimo_administrador'));
    if not exists (select 1 from public.perfis
                   where papel = 'administrador' and ativo and id <> old.id) then
      raise exception 'O sistema precisa de pelo menos um administrador ativo.';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
create trigger proteger_ultimo_administrador before update or delete on public.perfis
  for each row execute function privado.proteger_ultimo_administrador();

create function privado.aplicar_perfil_modelo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.permissoes (usuario_id, ferramenta_id, ver, criar, editar, excluir, aprovar)
  select new.id, ferramenta_id, ver, criar, editar, excluir, aprovar
  from public.perfil_modelo_permissoes where papel = new.papel
  on conflict do nothing;
  return new;
end;
$$;
create trigger aplicar_perfil_modelo after insert on public.perfis
  for each row execute function privado.aplicar_perfil_modelo();

-- Procedimento único, executado só no editor SQL pelo dono do projeto.
create function privado.criar_primeiro_administrador(email_usuario text, nome_usuario text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  usuario uuid;
begin
  perform pg_advisory_xact_lock(hashtext('primeiro_administrador'));
  if exists (select 1 from public.perfis where papel = 'administrador') then
    raise exception 'Já existe um administrador. Este procedimento não pode ser repetido.';
  end if;
  select id into usuario from auth.users where email = lower(email_usuario);
  if usuario is null then
    raise exception 'Crie antes o usuário em Authentication com este e-mail.';
  end if;
  insert into public.perfis (id, nome, papel) values (usuario, nome_usuario, 'administrador');
end;
$$;

-- Auditoria --------------------------------------------------------------

create function privado.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  depois jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  linha jsonb := coalesce(depois, antes);
begin
  insert into public.auditoria (quem, tabela, registro, operacao, antes, depois)
  values (auth.uid(), tg_table_name,
          coalesce(linha ->> 'id', linha ->> 'chave',
                   concat_ws(':', linha ->> 'usuario_id', linha ->> 'ferramenta_id')),
          tg_op, antes, depois);
  return null;
end;
$$;
create trigger auditar after insert or update or delete on public.perfis
  for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.permissoes
  for each row execute function privado.auditar();
create trigger auditar after insert or update or delete on public.configuracoes
  for each row execute function privado.auditar();

create function privado.impedir_alteracao_auditoria() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'A auditoria não pode ser alterada nem apagada.';
end;
$$;
create trigger somente_inclusao before update or delete on public.auditoria
  for each row execute function privado.impedir_alteracao_auditoria();
create trigger sem_truncate before truncate on public.auditoria
  for each statement execute function privado.impedir_alteracao_auditoria();

-- RLS e privilégios ------------------------------------------------------

alter table public.modulos enable row level security;
alter table public.ferramentas enable row level security;
alter table public.perfis enable row level security;
alter table public.permissoes enable row level security;
alter table public.perfil_modelo_permissoes enable row level security;
alter table public.configuracoes enable row level security;
alter table public.auditoria enable row level security;
alter table privado.atividade_sessao enable row level security;

revoke all on all tables in schema public from anon, authenticated;

grant select on public.modulos, public.ferramentas, public.perfil_modelo_permissoes,
  public.perfis, public.auditoria to authenticated;
grant update (nome, papel, ativo) on public.perfis to authenticated;
grant select, insert, update, delete on public.permissoes to authenticated;
grant select, insert, update on public.configuracoes to authenticated;

-- Edge Functions (convites)
grant select, insert, update on public.perfis to service_role;
grant select, insert, update, delete on public.permissoes to service_role;
revoke update, delete, truncate on public.auditoria from service_role;

create policy ler on public.modulos for select to authenticated using (privado.usuario_ativo());
create policy ler on public.ferramentas for select to authenticated using (privado.usuario_ativo());
create policy ler on public.perfil_modelo_permissoes for select to authenticated
  using (privado.tem_permissao('adm.usuarios', 'ver'));

-- O próprio perfil é legível mesmo sem aal2 ou desativado, para a tela explicar o motivo.
create policy ler on public.perfis for select to authenticated
  using (id = auth.uid() or privado.tem_permissao('adm.usuarios', 'ver'));
create policy alterar on public.perfis for update to authenticated
  using (id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'))
  with check (id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'));

create policy ler on public.permissoes for select to authenticated
  using ((usuario_id = auth.uid() and privado.usuario_ativo())
         or privado.tem_permissao('adm.usuarios', 'ver'));
create policy incluir on public.permissoes for insert to authenticated
  with check (usuario_id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'));
create policy alterar on public.permissoes for update to authenticated
  using (usuario_id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'))
  with check (usuario_id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'));
create policy excluir on public.permissoes for delete to authenticated
  using (usuario_id <> auth.uid() and privado.tem_permissao('adm.usuarios', 'editar'));

create policy ler on public.configuracoes for select to authenticated using (privado.usuario_ativo());
create policy incluir on public.configuracoes for insert to authenticated
  with check (privado.tem_permissao('adm.configuracoes', 'criar'));
create policy alterar on public.configuracoes for update to authenticated
  using (privado.tem_permissao('adm.configuracoes', 'editar'))
  with check (privado.tem_permissao('adm.configuracoes', 'editar'));

create policy ler on public.auditoria for select to authenticated
  using (privado.tem_permissao('adm.auditoria', 'ver'));

-- Cadastros do sistema ---------------------------------------------------

insert into public.modulos (id, nome, ordem) values
  ('contas', 'Contas da casa', 1),
  ('prest', 'Prestadores de serviço', 2),
  ('filhos', 'Filhos', 3),
  ('adm', 'Administração', 4);

insert into public.ferramentas (id, modulo_id, nome)
select split_part(id, '.', 1) || '.' || split_part(id, '.', 2), split_part(id, '.', 1), nome
from (values
  ('contas.painel', 'Painel'), ('contas.pagar', 'Contas a pagar'), ('contas.receitas', 'Receitas'),
  ('contas.recorrentes', 'Recorrentes'), ('contas.parcelamentos', 'Parcelamentos'),
  ('contas.carteiras', 'Contas e carteiras'), ('contas.cartoes', 'Cartões de crédito'),
  ('contas.orcamento', 'Orçamento'), ('contas.importacao', 'Importação de extrato'),
  ('contas.relatorios', 'Relatórios'),
  ('prest.cadastro', 'Cadastro'), ('prest.horario', 'Horário previsto'),
  ('prest.registro', 'Registro diário'), ('prest.ocorrencias', 'Ocorrências'),
  ('prest.atestado', 'Motivo e anexo de atestado'), ('prest.fechamento', 'Fechamento mensal'),
  ('prest.pagamentos', 'Pagamentos'), ('prest.diarias', 'Diárias e serviços'),
  ('prest.relatorios', 'Relatórios'),
  ('filhos.perfil', 'Perfil'), ('filhos.emergencia', 'Ficha de emergência'),
  ('filhos.agenda', 'Agenda'), ('filhos.escola', 'Escola'), ('filhos.tarefas', 'Tarefas e avaliações'),
  ('filhos.pedagogico', 'Acompanhamento pedagógico'), ('filhos.atividades', 'Atividades extracurriculares'),
  ('filhos.transporte', 'Transporte'), ('filhos.materiais', 'Materiais e uniformes'),
  ('filhos.custos', 'Custos'),
  ('adm.usuarios', 'Usuários'), ('adm.configuracoes', 'Configurações'),
  ('adm.auditoria', 'Auditoria'), ('adm.backup', 'Backup')
) as t(id, nome);

insert into public.perfil_modelo_permissoes (papel, ferramenta_id, ver, criar, editar, excluir, aprovar)
select 'gestor', id, true, true, true, true, true from public.ferramentas where modulo_id <> 'adm';

insert into public.perfil_modelo_permissoes (papel, ferramenta_id, ver)
select 'cuidador', id, true from public.ferramentas
where id in ('filhos.agenda', 'filhos.tarefas', 'filhos.atividades', 'filhos.transporte');

insert into public.perfil_modelo_permissoes (papel, ferramenta_id, ver)
select 'prestador', id, true from public.ferramentas
where id in ('prest.horario', 'prest.registro', 'prest.ocorrencias', 'prest.fechamento', 'prest.pagamentos');

insert into public.configuracoes (chave, valor) values ('sessao_inatividade_minutos', '30');
