begin;
alter default privileges grant execute on functions to public;
create extension if not exists pgtap with schema extensions;
select plan(13);

-- Parte de um banco sem perfis (desfeito no rollback)
alter table public.perfis disable trigger proteger_ultimo_administrador;
delete from public.perfis;
alter table public.perfis enable trigger proteger_ultimo_administrador;

insert into auth.users (id, email) values
  ('20000000-0000-0000-0000-00000000000a', 'admin2@exemplo.test'),
  ('20000000-0000-0000-0000-00000000000b', 'gestor2@exemplo.test'),
  ('20000000-0000-0000-0000-00000000000c', 'novo@exemplo.test');
insert into auth.sessions (id, user_id, created_at, updated_at)
select ('30000000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid, id, now(), now()
from auth.users where id::text like '20000000%';
insert into public.perfis (id, nome, papel) values
  ('20000000-0000-0000-0000-00000000000a', 'Pessoa A', 'administrador'),
  ('20000000-0000-0000-0000-00000000000b', 'Pessoa B', 'gestor');

create function pg_temp.entrar(letra text, aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '20000000-0000-0000-0000-00000000000' || letra,
    'session_id', '30000000-0000-0000-0000-00000000000' || letra,
    'role', 'authenticated', 'aal', aal)::text, true);
$$;

set local role anon;
select throws_ok($$ select public.pode('contas.pagar', 'ver') $$, '42501', null, 'visitante não consulta permissão');
select throws_ok($$ select public.criar_perfil('20000000-0000-0000-0000-00000000000c', 'X', 'consulta') $$,
  '42501', null, 'visitante não cria perfil');
reset role;

select pg_temp.entrar('b');
set local role authenticated;
select is(public.pode('contas.pagar', 'ver'), true, 'gestor pode ver contas');
select throws_ok($$ select public.criar_perfil('20000000-0000-0000-0000-00000000000c', 'X', 'administrador') $$,
  '42501', null, 'gestor não cria perfil');
select throws_ok($$ select public.aplicar_modelo('20000000-0000-0000-0000-00000000000b') $$,
  '42501', null, 'gestor não reaplica modelo');
reset role;

select pg_temp.entrar('a', 'aal2');
set local role authenticated;
select lives_ok($$ select public.criar_perfil('20000000-0000-0000-0000-00000000000c', 'Pessoa C', 'cuidador') $$,
  'administrador cria perfil');
select is((select quem from public.auditoria where tabela = 'perfis'
           and registro = '20000000-0000-0000-0000-00000000000c'),
  '20000000-0000-0000-0000-00000000000a'::uuid, 'auditoria registra quem convidou');
update public.permissoes set excluir = true where usuario_id = '20000000-0000-0000-0000-00000000000c';
select public.aplicar_modelo('20000000-0000-0000-0000-00000000000c');
select is((select count(*) from public.permissoes
           where usuario_id = '20000000-0000-0000-0000-00000000000c' and ver and not excluir),
  4::bigint, 'reaplicar volta ao perfil-modelo');
select throws_ok($$ select public.aplicar_modelo('20000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'não reaplica em si mesmo');
reset role;

-- Quem ativou duas etapas não entra só com a senha
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, secret)
values (gen_random_uuid(), '20000000-0000-0000-0000-00000000000b', 'totp', 'verified', now(), now(), 'x');
select pg_temp.entrar('b');
set local role authenticated;
select is(public.pode('contas.pagar', 'ver'), false, 'com duas etapas ativas, aal1 é negado');
reset role;
select pg_temp.entrar('b', 'aal2');
set local role authenticated;
select is(public.pode('contas.pagar', 'ver'), true, 'com aal2 entra');
reset role;

select throws_ok($$ update public.configuracoes set valor = '"abc"' where chave = 'sessao_inatividade_minutos' $$,
  '23514', null, 'inatividade não aceita texto');
select throws_ok($$ update public.configuracoes set valor = '1' where chave = 'sessao_inatividade_minutos' $$,
  '23514', null, 'inatividade tem mínimo de 5 minutos');

select * from finish();
rollback;
