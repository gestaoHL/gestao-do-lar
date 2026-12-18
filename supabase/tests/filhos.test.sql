begin;
alter default privileges grant execute on functions to public;
create extension if not exists pgtap with schema extensions;
select plan(12);

alter table public.perfis disable trigger proteger_ultimo_administrador;
delete from public.perfis;
alter table public.perfis enable trigger proteger_ultimo_administrador;

insert into auth.users (id, email)
select ('a0000000-0000-0000-0000-00000000000' || l)::uuid, l || '.filhos@exemplo.test' from unnest(array['b','c','e']) l;
insert into auth.sessions (id, user_id, created_at, updated_at)
select ('a1000000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid, id, now(), now()
from auth.users where id::text like 'a0000000%';
insert into public.perfis (id, nome, papel) values
  ('a0000000-0000-0000-0000-00000000000b', 'Gestor', 'gestor'),
  ('a0000000-0000-0000-0000-00000000000c', 'Cuidadora', 'cuidador'),
  ('a0000000-0000-0000-0000-00000000000e', 'Consulta', 'consulta');
insert into public.filhos (id, nome) values
  ('a2000000-0000-0000-0000-000000000001', 'Criança A'), ('a2000000-0000-0000-0000-000000000002', 'Criança B');
insert into public.filhos_atribuidos values
  ('a0000000-0000-0000-0000-00000000000c', 'a2000000-0000-0000-0000-000000000001');

create function pg_temp.entrar(letra text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', 'a0000000-0000-0000-0000-00000000000' || letra,
    'session_id', 'a1000000-0000-0000-0000-00000000000' || letra,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

set local role anon;
select throws_ok('select * from public.filhos', '42501', null, 'visitante não lê');
reset role;

select pg_temp.entrar('b');
set local role authenticated;
select lives_ok($$ insert into public.compromissos (filho_id, tipo, titulo, data)
  select id, 'prova', 'Prova fictícia', '2026-03-02' from public.filhos $$, 'gestor cria agenda dos dois');
insert into public.ficha_emergencia (filho_id, alergias) values ('a2000000-0000-0000-0000-000000000001', 'fictícia');
select lives_ok($$ select public.lancar_custo('a2000000-0000-0000-0000-000000000001', 'mensalidade', 'Mensalidade', 500, '2026-03-05') $$,
  'custo gera conta');
select is((select count(*) from public.lancamentos where valor = 500), 1::bigint, 'sem duplicidade');
reset role;

select pg_temp.entrar('c');
set local role authenticated;
select is((select count(*) from public.filhos), 1::bigint, 'cuidador só vê o filho atribuído');
select is((select count(*) from public.compromissos), 1::bigint, 'e só a agenda dele');
select is_empty($$ select 1 from public.lancamentos union all select 1 from public.custos_filhos
  union all select 1 from public.custos_dos_filhos() $$, 'cuidador não vê valores');
select is_empty('select 1 from public.ficha_emergencia', 'ficha de emergência exige permissão própria');
select throws_ok($$ insert into public.compromissos (filho_id, tipo, titulo, data)
  values ('a2000000-0000-0000-0000-000000000001', 'evento', 'x', '2026-03-02') $$, '42501', null, 'cuidador não grava');
select throws_ok($$ select public.lancar_custo('a2000000-0000-0000-0000-000000000001', 'outro', 'x', 1, '2026-03-05') $$,
  '42501', null, 'cuidador não lança custo');
select throws_ok($$ insert into public.filhos_atribuidos values
  ('a0000000-0000-0000-0000-00000000000c', 'a2000000-0000-0000-0000-000000000002') $$, '42501', null, 'não se atribui filhos');
reset role;

select pg_temp.entrar('e');
set local role authenticated;
select is_empty('select 1 from public.filhos', 'consulta sem permissão não vê filhos');
reset role;

select * from finish();
rollback;
