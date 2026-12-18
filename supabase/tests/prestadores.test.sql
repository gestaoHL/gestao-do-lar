begin;
alter default privileges grant execute on functions to public;
create extension if not exists pgtap with schema extensions;
select plan(20);

alter table public.perfis disable trigger proteger_ultimo_administrador;
delete from public.perfis;
alter table public.perfis enable trigger proteger_ultimo_administrador;

insert into auth.users (id, email)
select ('90000000-0000-0000-0000-00000000000' || l)::uuid, l || '.prest@exemplo.test' from unnest(array['b','d','f','e']) l;
insert into auth.sessions (id, user_id, created_at, updated_at)
select ('91000000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid, id, now(), now()
from auth.users where id::text like '90000000%';
insert into public.perfis (id, nome, papel) values
  ('90000000-0000-0000-0000-00000000000b', 'Gestor', 'gestor'),
  ('90000000-0000-0000-0000-00000000000d', 'Prestadora D', 'prestador'),
  ('90000000-0000-0000-0000-00000000000f', 'Prestador F', 'prestador'),
  ('90000000-0000-0000-0000-00000000000e', 'Consulta', 'consulta');
insert into public.permissoes (usuario_id, ferramenta_id, ver)
select '90000000-0000-0000-0000-00000000000e', f, true from unnest(array['prest.ocorrencias', 'prest.registro', 'contas.pagar']) f;
insert into public.prestadores (id, nome, contratacao, usuario_id) values
  ('92000000-0000-0000-0000-00000000000d', 'Prestadora D', 'mensalista', '90000000-0000-0000-0000-00000000000d'),
  ('92000000-0000-0000-0000-00000000000f', 'Prestador F', 'diarista', '90000000-0000-0000-0000-00000000000f');

create function pg_temp.entrar(letra text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '90000000-0000-0000-0000-00000000000' || letra,
    'session_id', '91000000-0000-0000-0000-00000000000' || letra,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

set local role anon;
select throws_ok('select * from public.prestadores', '42501', null, 'visitante não lê');
reset role;

select pg_temp.entrar('b');
set local role authenticated;
select lives_ok($$ insert into public.ocorrencias (id, prestador_id, tipo, inicio, fim, justificada, confirmada)
  values ('93000000-0000-0000-0000-000000000001', '92000000-0000-0000-0000-00000000000d', 'falta', '2026-03-10', '2026-03-10', false, true) $$,
  'gestor registra falta');
select throws_ok($$ insert into public.ocorrencias (prestador_id, tipo, inicio, fim)
  values ('92000000-0000-0000-0000-00000000000d', 'atestado', '2026-03-10', '2026-03-12') $$,
  'P0001', null, 'falta e atestado no mesmo dia são bloqueados');
select lives_ok($$ select public.converter_em_atestado('93000000-0000-0000-0000-000000000001') $$, 'converte em atestado');
select is((select count(*) from public.ocorrencias where prestador_id = '92000000-0000-0000-0000-00000000000d'), 2::bigint,
  'o histórico é mantido');
insert into public.atestado_detalhe (ocorrencia_id, motivo)
select id, 'motivo fictício' from public.ocorrencias where tipo = 'atestado';
insert into public.ocorrencias (prestador_id, tipo, inicio, fim, minutos)
values ('92000000-0000-0000-0000-00000000000f', 'atraso', '2026-03-11', '2026-03-11', 12);

select throws_ok($$ select public.salvar_pagamento(null, '92000000-0000-0000-0000-00000000000d', '2026-03-01', '2026-04-07', 555.69,
  (select jsonb_build_array(jsonb_build_object('tipo', id, 'valor', '331.69')) from public.tipos_gasto where nome = 'INSS'), false, null) $$,
  'P0001', null, 'a distribuição precisa somar o total');
select lives_ok($$ select public.salvar_pagamento(null, '92000000-0000-0000-0000-00000000000d', '2026-03-01', '2026-04-07', 555.69,
  (select jsonb_agg(jsonb_build_object('tipo', id, 'valor', case nome when 'INSS' then '331.69' else '224.00' end))
   from public.tipos_gasto where nome in ('INSS', 'FGTS')), false, null) $$, 'guia única em dois tipos');
select public.salvar_pagamento((select id from public.pagamentos), '92000000-0000-0000-0000-00000000000d', '2026-03-01', '2026-04-07', 600.00,
  (select jsonb_build_array(jsonb_build_object('tipo', id, 'valor', '600.00')) from public.tipos_gasto where nome = 'INSS'), false, null);
select is((select count(*) || ':' || sum(valor) from public.lancamentos where restrito), '1:600.00', 'editar não duplica a conta');

select public.salvar_fechamento('2026-03-01', '2026-03-31', 'conferido', '{}', null);
select lives_ok($$ select public.salvar_fechamento('2026-03-01', '2026-03-31', 'enviado', '{"x":1}', null) $$, 'envia à folha');
select throws_ok($$ insert into public.registros_diarios (prestador_id, data, entrada, saida)
  values ('92000000-0000-0000-0000-00000000000d', '2026-03-05', '08:00', '17:00') $$, 'P0001', null, 'período enviado fica bloqueado');
select throws_ok($$ select public.salvar_fechamento('2026-03-01', '2026-03-31', 'aberto', null, '') $$,
  'P0001', null, 'reabrir exige motivo');
select public.salvar_fechamento('2026-03-01', '2026-03-31', 'aberto', null, 'correção fictícia');
select lives_ok($$ insert into public.registros_diarios (prestador_id, data, entrada, saida)
  values ('92000000-0000-0000-0000-00000000000d', '2026-03-05', '08:00', '17:00') $$, 'reaberto aceita alteração');
insert into public.prestador_sensivel (prestador_id, cpf) values ('92000000-0000-0000-0000-00000000000d', '000.000.000-00');
reset role;

select pg_temp.entrar('d');
set local role authenticated;
select is((select count(*) from public.prestadores), 1::bigint, 'prestador vê só o próprio cadastro');
select is_empty($$ select 1 from public.ocorrencias where prestador_id <> '92000000-0000-0000-0000-00000000000d' $$,
  'prestador não vê dados de outro');
select is((select count(*) from public.situacao_pagamentos()), 1::bigint, 'prestador acompanha o próprio pagamento');
select is_empty('select 1 from public.lancamentos union all select 1 from public.prestador_sensivel',
  'prestador não vê contas nem dados sensíveis');
reset role;

select pg_temp.entrar('e');
set local role authenticated;
select isnt_empty('select 1 from public.ocorrencias', 'consulta vê a frequência');
select is_empty('select 1 from public.atestado_detalhe', 'sem a permissão específica, não vê o motivo do atestado');
select is_empty('select 1 from public.lancamentos where restrito', 'quem só vê contas não vê pagamentos de prestadores');
select throws_ok($$ select public.converter_em_atestado('93000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'consulta não converte');
reset role;

select * from finish();
rollback;
