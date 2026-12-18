begin;
alter default privileges grant execute on functions to public;
create extension if not exists pgtap with schema extensions;
select plan(22);

alter table public.perfis disable trigger proteger_ultimo_administrador;
delete from public.perfis;
alter table public.perfis enable trigger proteger_ultimo_administrador;

insert into auth.users (id, email) values
  ('40000000-0000-0000-0000-00000000000b', 'gestor3@exemplo.test'),
  ('40000000-0000-0000-0000-00000000000c', 'cuidador3@exemplo.test'),
  ('40000000-0000-0000-0000-00000000000e', 'consulta3@exemplo.test');
insert into auth.sessions (id, user_id, created_at, updated_at)
select ('50000000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid, id, now(), now()
from auth.users where id::text like '40000000%';
insert into public.perfis (id, nome, papel) values
  ('40000000-0000-0000-0000-00000000000b', 'Pessoa B', 'gestor'),
  ('40000000-0000-0000-0000-00000000000c', 'Pessoa C', 'cuidador'),
  ('40000000-0000-0000-0000-00000000000e', 'Pessoa E', 'consulta');
insert into public.permissoes (usuario_id, ferramenta_id, ver)
values ('40000000-0000-0000-0000-00000000000e', 'contas.pagar', true);

create function pg_temp.entrar(letra text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '40000000-0000-0000-0000-00000000000' || letra,
    'session_id', '50000000-0000-0000-0000-00000000000' || letra,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

set local role anon;
select throws_ok('select * from public.lancamentos', '42501', null, 'visitante não lê contas');
select throws_ok('select * from public.saldos()', '42501', null, 'visitante não vê saldos');
reset role;

select pg_temp.entrar('b');
set local role authenticated;
select lives_ok($$ insert into public.contas_financeiras (id, nome, tipo, saldo_inicial)
  values ('60000000-0000-0000-0000-000000000001', 'Conta fictícia', 'banco', 1000),
         ('60000000-0000-0000-0000-000000000002', 'Dinheiro fictício', 'dinheiro', 0) $$, 'gestor cria contas');
select lives_ok($$ insert into public.lancamentos (id, tipo, descricao, valor, competencia, vencimento)
  values ('70000000-0000-0000-0000-000000000001', 'despesa', 'Energia fictícia', 100, '2026-01-01', '2026-01-10') $$,
  'gestor lança despesa');
select lives_ok($$ insert into public.baixas (lancamento_id, conta_id, pago_em, valor, multa, juros, desconto)
  values ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '2026-01-12', 40, 2, 1, 0) $$,
  'baixa parcial com multa e juros');
select is((select situacao from public.lancamentos_situacao where id = '70000000-0000-0000-0000-000000000001'),
  'parcial', 'situação calculada');
select throws_ok($$ insert into public.baixas (lancamento_id, conta_id, pago_em, valor)
  values ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '2026-01-13', 61) $$,
  'P0001', null, 'não paga mais que o valor');
select lives_ok($$ insert into public.transferencias (origem_id, destino_id, valor, data)
  values ('60000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000002', 200, '2026-01-13') $$, 'transferência');
select is((select saldo from public.saldos() where id = '60000000-0000-0000-0000-000000000001'),
  757.00, 'saldo desconta baixa com acréscimos e transferência');
select throws_ok($$ select public.criar_parcelamento('Sofá fictício', null, null, 100.00,
  '[{"valor":"33.33","vencimento":"2026-02-10"},{"valor":"33.33","vencimento":"2026-03-10"}]') $$,
  'P0001', null, 'parcelas precisam somar o total');
select lives_ok($$ select public.criar_parcelamento('Sofá fictício', null, null, 100.00,
  '[{"valor":"33.33","vencimento":"2026-02-10"},{"valor":"33.33","vencimento":"2026-03-10"},{"valor":"33.34","vencimento":"2026-04-10"}]') $$,
  'cria parcelamento');
select lives_ok($$ select public.criar_recorrencia('Internet fictícia', null, null, 90.00, true,
  array['2026-02-05','2026-03-05','2026-04-05']::date[]) $$, 'cria recorrência');
select public.alterar_serie((select id from public.lancamentos where descricao = 'Internet fictícia'
  and vencimento = '2026-03-05'), 'Internet fictícia', 95.00, false);
select is((select string_agg(valor::text, ',' order by vencimento) from public.lancamentos where descricao = 'Internet fictícia'),
  '90.00,95.00,95.00', 'este e os próximos');
insert into public.categorias (id, nome, tipo, exige_comprovante)
values ('80000000-0000-0000-0000-000000000001', 'Escola fictícia', 'despesa', true);
insert into public.lancamentos (id, tipo, descricao, valor, competencia, vencimento, categoria_id)
values ('70000000-0000-0000-0000-000000000002', 'despesa', 'Mensalidade fictícia', 50, '2026-01-01', '2026-01-10',
  '80000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into public.baixas (lancamento_id, conta_id, pago_em, valor)
  values ('70000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', '2026-01-10', 50) $$,
  'P0001', null, 'categoria exige comprovante para quitar');
select throws_ok('delete from public.lancamentos', '42501', null, 'exclusão é lógica: sem DELETE');
reset role;

select pg_temp.entrar('b');
set local role authenticated;
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('anexos', '70000000-0000-0000-0000-000000000001/nota.pdf') $$, 'gestor anexa arquivo');

select pg_temp.entrar('e');
set local role authenticated;
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('anexos', '70000000-0000-0000-0000-000000000001/x.pdf') $$,
  '42501', null, 'consulta não anexa');
select isnt_empty('select 1 from public.lancamentos', 'consulta lê o que foi liberado');
update public.lancamentos set valor = 1;
select is((select count(*) from public.lancamentos where valor = 1), 0::bigint, 'consulta não altera');
reset role;

select pg_temp.entrar('c');
set local role authenticated;
select is_empty('select 1 from public.lancamentos union all select 1 from public.baixas', 'cuidador não vê valores');
select throws_ok('select * from public.saldos()', '42501', null, 'cuidador não vê saldos');
select is_empty($$ select 1 from storage.objects where bucket_id = 'anexos' $$, 'cuidador não abre anexos');
reset role;

select * from finish();
rollback;
