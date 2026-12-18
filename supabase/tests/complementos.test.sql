begin;
alter default privileges grant execute on functions to public;
create extension if not exists pgtap with schema extensions;
select plan(10);

alter table public.perfis disable trigger proteger_ultimo_administrador;
delete from public.perfis;
alter table public.perfis enable trigger proteger_ultimo_administrador;

insert into auth.users (id, email)
select ('b0000000-0000-0000-0000-00000000000' || l)::uuid, l || '.comp@exemplo.test' from unnest(array['b','c']) l;
insert into auth.sessions (id, user_id, created_at, updated_at)
select ('b1000000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid, id, now(), now()
from auth.users where id::text like 'b0000000%';
insert into public.perfis (id, nome, papel) values
  ('b0000000-0000-0000-0000-00000000000b', 'Gestor', 'gestor'),
  ('b0000000-0000-0000-0000-00000000000c', 'Cuidadora', 'cuidador');

create function pg_temp.entrar(letra text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', 'b0000000-0000-0000-0000-00000000000' || letra,
    'session_id', 'b1000000-0000-0000-0000-00000000000' || letra,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

select pg_temp.entrar('b');
set local role authenticated;
insert into public.contas_financeiras (id, nome, tipo) values ('b2000000-0000-0000-0000-000000000001', 'Conta', 'banco');
insert into public.cartoes (id, nome, final4, dia_fechamento, dia_vencimento)
values ('b3000000-0000-0000-0000-000000000001', 'Cartão fictício', '0000', 25, 5);
select throws_ok($$ insert into public.cartoes (nome, final4, dia_fechamento, dia_vencimento)
  values ('x', '4111111111111111', 1, 1) $$, '23514', null, 'não aceita número completo do cartão');
select lives_ok($$ select public.criar_compra('b3000000-0000-0000-0000-000000000001', 'Compra fictícia', null, '2026-03-10',
  '[{"valor":"50.00","fatura":"2026-03-01","vencimento":"2026-04-05"},{"valor":"50.00","fatura":"2026-04-01","vencimento":"2026-05-05"}]') $$,
  'compra parcelada no cartão');
select is(public.pagar_fatura('b3000000-0000-0000-0000-000000000001', '2026-03-01', 'b2000000-0000-0000-0000-000000000001', '2026-04-05'),
  50.00, 'paga a fatura');
select is((select count(*) from public.lancamentos where tipo = 'despesa'), 2::bigint, 'pagar a fatura não cria despesa');
select throws_ok($$ select public.pagar_fatura('b3000000-0000-0000-0000-000000000001', '2026-03-01',
  'b2000000-0000-0000-0000-000000000001', '2026-04-05') $$, 'P0001', null, 'não paga duas vezes');
select lives_ok($$ select public.importar_item('b2000000-0000-0000-0000-000000000001', 'id-1', '2026-03-10', -12.34, 'Padaria', null) $$,
  'importa item novo');
select throws_ok($$ select public.importar_item('b2000000-0000-0000-0000-000000000001', 'id-1', '2026-03-10', -12.34, 'Padaria', null) $$,
  'P0001', null, 'bloqueia duplicidade');
insert into public.alerta_preferencias (tipo, dias) values ('contas', 3);
reset role;

select pg_temp.entrar('c');
set local role authenticated;
select is_empty('select 1 from public.cartoes union all select 1 from public.extrato_itens union all select 1 from public.orcamentos',
  'cuidador não vê cartões, extrato nem orçamento');
select is_empty('select 1 from public.alerta_preferencias', 'preferência é só do próprio usuário');
select throws_ok($$ select public.importar_item('b2000000-0000-0000-0000-000000000001', 'id-2', '2026-03-10', -1, 'x', null) $$,
  '42501', null, 'cuidador não importa');
reset role;

select * from finish();
rollback;
