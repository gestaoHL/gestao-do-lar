begin;
-- só dentro desta transação: libera as funções do pgTAP para os papéis testados
alter default privileges grant execute on functions to public;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Parte de um banco sem perfis (desfeito no rollback)
alter table public.perfis disable trigger proteger_ultimo_administrador;
delete from public.perfis;
alter table public.perfis enable trigger proteger_ultimo_administrador;

-- Usuários fictícios
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@exemplo.test'),
  ('00000000-0000-0000-0000-00000000000b', 'gestor@exemplo.test'),
  ('00000000-0000-0000-0000-00000000000c', 'cuidador@exemplo.test'),
  ('00000000-0000-0000-0000-00000000000d', 'prestador@exemplo.test'),
  ('00000000-0000-0000-0000-00000000000e', 'consulta@exemplo.test');

insert into auth.sessions (id, user_id, created_at, updated_at)
select ('10000000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid, id, now(), now()
from auth.users where email like '%@exemplo.test';

select lives_ok($$ select privado.criar_primeiro_administrador('admin@exemplo.test', 'Pessoa A') $$,
  'cria o primeiro administrador');
select throws_ok($$ select privado.criar_primeiro_administrador('gestor@exemplo.test', 'Pessoa B') $$,
  'P0001', null, 'o procedimento deixa de funcionar depois do primeiro');

insert into public.perfis (id, nome, papel) values
  ('00000000-0000-0000-0000-00000000000b', 'Pessoa B', 'gestor'),
  ('00000000-0000-0000-0000-00000000000c', 'Pessoa C', 'cuidador'),
  ('00000000-0000-0000-0000-00000000000d', 'Pessoa D', 'prestador'),
  ('00000000-0000-0000-0000-00000000000e', 'Pessoa E', 'consulta');

select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'privado') and c.relkind in ('r', 'p') and not c.relrowsecurity
$$, 'nenhuma tabela sem RLS');

select is_empty($$
  select table_name || ':' || privilege_type from information_schema.role_table_grants
  where table_schema in ('public', 'privado') and grantee in ('anon', 'PUBLIC')
$$, 'anônimo não tem privilégio em nenhuma tabela');

create function pg_temp.entrar(letra text, aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-0000-0000-00000000000' || letra,
    'session_id', '10000000-0000-0000-0000-00000000000' || letra,
    'role', 'authenticated', 'aal', aal)::text, true);
$$;

set local role anon;
select throws_ok('select * from public.perfis', '42501', null, 'visitante não lê');
select throws_ok($$ insert into public.configuracoes values ('x', '1') $$, '42501', null, 'visitante não grava');
reset role;

-- Consulta
select pg_temp.entrar('e');
set local role authenticated;
select is((select count(*) from public.perfis), 1::bigint, 'usuário comum vê só o próprio perfil');
select throws_ok($$ insert into public.permissoes (usuario_id, ferramenta_id, ver)
  values ('00000000-0000-0000-0000-00000000000e', 'contas.pagar', true) $$,
  '42501', null, 'usuário comum não se dá permissão');
update public.perfis set papel = 'administrador' where id = auth.uid();
select is((select papel from public.perfis where id = auth.uid()), 'consulta', 'não altera o próprio papel');
select is(privado.tem_permissao('contas.pagar', 'ver'), false, 'sem permissão explícita, negado');
reset role;

-- Gestor e perfil-modelo
select pg_temp.entrar('b');
set local role authenticated;
select is(privado.tem_permissao('contas.pagar', 'aprovar'), true, 'gestor recebe o perfil-modelo');
select is(privado.tem_permissao('adm.usuarios', 'ver'), false, 'gestor não administra');
reset role;

update public.perfis set ativo = false where id = '00000000-0000-0000-0000-00000000000b';
set local role authenticated;
select is(privado.tem_permissao('contas.pagar', 'ver'), false, 'desativado perde o acesso na hora');
reset role;

-- Administrador e duas etapas
select pg_temp.entrar('a');
set local role authenticated;
select is(privado.tem_permissao('adm.usuarios', 'ver'), false, 'administrador sem aal2 é negado');
reset role;
select pg_temp.entrar('a', 'aal2');
set local role authenticated;
select is(privado.tem_permissao('adm.usuarios', 'editar'), true, 'administrador com aal2 administra');
select throws_ok($$ insert into public.permissoes (usuario_id, ferramenta_id, ver)
  values ('00000000-0000-0000-0000-00000000000a', 'contas.pagar', false) $$,
  '42501', null, 'administrador não mexe nas próprias permissões');
reset role;

select throws_ok($$ update public.perfis set ativo = false where id = '00000000-0000-0000-0000-00000000000a' $$,
  'P0001', null, 'sempre resta um administrador ativo');

-- Inatividade
insert into privado.atividade_sessao (sessao_id, ultima_em)
values ('10000000-0000-0000-0000-00000000000e', now() - interval '31 minutes');
insert into public.permissoes (usuario_id, ferramenta_id, ver)
values ('00000000-0000-0000-0000-00000000000e', 'contas.pagar', true)
on conflict (usuario_id, ferramenta_id) do update set ver = true;
select pg_temp.entrar('e');
set local role authenticated;
select is(privado.tem_permissao('contas.pagar', 'ver'), false, 'sessão inativa perde o acesso');
select is(public.registrar_atividade(), false, 'sessão vencida não é revivida');
reset role;

-- Auditoria
select isnt_empty($$ select 1 from public.auditoria where tabela = 'perfis' $$, 'alterações são auditadas');
select throws_ok('delete from public.auditoria', 'P0001', null, 'auditoria não é apagada');

select is_empty($$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'privado') and has_function_privilege('anon', p.oid, 'execute')
    and p.proowner = 'postgres'::regrole
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    and n.nspname = 'public'
$$, 'anônimo não executa nenhuma função exposta');

select pg_temp.entrar('e');
set local role authenticated;
select is(public.sessao_ativa(), false, 'consulta a sessão sem revivê-la');
reset role;
update privado.atividade_sessao set ultima_em = now() where sessao_id = '10000000-0000-0000-0000-00000000000e';
set local role authenticated;
select is(public.sessao_ativa(), true, 'sessão em uso continua ativa');
reset role;

select * from finish();
rollback;
