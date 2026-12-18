-- Prestadores: frequência, fechamento e registro de pagamentos. Nenhum cálculo de folha.

create table public.feriados (
  data date primary key,
  nome text not null check (length(nome) between 1 and 80)
);

create table public.prestadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  funcao text check (length(funcao) <= 80),
  contratacao text not null check (contratacao in ('mensalista', 'diarista', 'autonomo', 'empresa')),
  inicio date,
  fim date,
  contato text check (length(contato) <= 200),
  usuario_id uuid unique references public.perfis on delete set null
);

create table public.prestador_sensivel (
  prestador_id uuid primary key references public.prestadores on delete cascade,
  cpf text check (length(cpf) <= 20),
  pix text check (length(pix) <= 140),
  banco text check (length(banco) <= 200)
);

create table public.horarios_previstos (
  id uuid primary key default gen_random_uuid(),
  prestador_id uuid not null references public.prestadores,
  vigente_desde date not null,
  dias jsonb not null check (jsonb_typeof(dias) = 'object'),
  unique (prestador_id, vigente_desde)
);

create table public.registros_diarios (
  id uuid primary key default gen_random_uuid(),
  prestador_id uuid not null references public.prestadores,
  data date not null,
  entrada time not null,
  saida time not null,
  intervalo int not null default 0 check (intervalo between 0 and 720),
  unique (prestador_id, data)
);

create table public.ocorrencias (
  id uuid primary key default gen_random_uuid(),
  prestador_id uuid not null references public.prestadores,
  tipo text not null check (tipo in ('falta', 'atestado', 'atraso', 'saida_antecipada', 'hora_extra',
                                     'ferias', 'licenca', 'folga', 'feriado')),
  inicio date not null,
  fim date not null check (fim >= inicio),
  dia_inteiro boolean not null default true,
  minutos int check (minutos > 0),
  justificada boolean,
  classificacao text check (classificacao in ('trabalho', 'folga', 'feriado')),
  autorizado_por text check (length(autorizado_por) <= 120),
  observacao text check (length(observacao) <= 500),
  confirmada boolean not null default false,
  convertida_em uuid references public.ocorrencias deferrable initially deferred,
  excluido_em timestamptz,
  check (tipo not in ('atraso', 'saida_antecipada', 'hora_extra') or (minutos is not null and inicio = fim)),
  check (tipo <> 'hora_extra' or classificacao is not null)
);
create index on public.ocorrencias (prestador_id, inicio) where excluido_em is null;

create table public.atestado_detalhe (
  ocorrencia_id uuid primary key references public.ocorrencias,
  motivo text check (length(motivo) <= 500),
  entregue_em date,
  anexo text check (anexo like ocorrencia_id::text || '/%')
);

create table public.fechamentos (
  id uuid primary key default gen_random_uuid(),
  inicio date not null,
  fim date not null check (fim >= inicio),
  situacao text not null default 'aberto' check (situacao in ('aberto', 'conferido', 'enviado')),
  versao int not null default 0,
  unique (inicio, fim)
);

create table public.fechamento_versoes (
  id uuid primary key default gen_random_uuid(),
  fechamento_id uuid not null references public.fechamentos,
  versao int not null,
  resumo jsonb not null,
  motivo_reabertura text,
  criada_em timestamptz not null default now(),
  unique (fechamento_id, versao)
);

create table public.tipos_gasto (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) between 1 and 60),
  ativo boolean not null default true
);
insert into public.tipos_gasto (nome) values ('Salário'), ('Vale-transporte'), ('INSS'), ('FGTS'),
  ('Férias e 13º'), ('Outros encargos e benefícios'), ('Diárias e serviços');

-- Contas geradas por pagamentos só aparecem para quem vê "Pagamentos".
alter table public.lancamentos add column restrito boolean not null default false;
create or replace view public.lancamentos_situacao with (security_invoker = true) as
select l.id, l.tipo, l.descricao, l.favorecido, l.categoria_id, l.valor, l.competencia, l.vencimento,
  l.forma_pagamento, l.codigo_pagamento, l.responsavel, l.observacoes, l.previsto, l.cancelado, l.excluido_em,
  l.recorrencia_id, l.parcelamento_id, l.parcela, l.criado_em, coalesce(b.pago, 0)::numeric(14,2) as pago,
  case
    when l.cancelado then 'cancelada'
    when coalesce(b.pago, 0) >= l.valor then 'paga'
    when coalesce(b.pago, 0) > 0 then 'parcial'
    when l.previsto then 'prevista'
    else 'aberta'
  end as situacao, l.restrito
from public.lancamentos l
left join (
  select lancamento_id, sum(valor) as pago from public.baixas where excluido_em is null group by lancamento_id
) b on b.lancamento_id = l.id
where l.excluido_em is null;

create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  prestador_id uuid not null references public.prestadores,
  referencia date not null check (extract(day from referencia) = 1),
  total numeric(14,2) not null check (total > 0),
  lancamento_id uuid not null unique references public.lancamentos,
  diaria boolean not null default false,
  servico text check (length(servico) <= 200)
);

create table public.pagamento_itens (
  pagamento_id uuid not null references public.pagamentos on delete cascade,
  tipo_gasto_id uuid not null references public.tipos_gasto,
  valor numeric(14,2) not null check (valor > 0),
  primary key (pagamento_id, tipo_gasto_id)
);

-- Escopo -------------------------------------------------------------------

-- O perfil "prestador" só enxerga o que é seu, mesmo com a ferramenta liberada.
create function privado.ve_prestador(prestador uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p where p.id = auth.uid() and (
    p.papel <> 'prestador'
    or exists (select 1 from public.prestadores x where x.id = prestador and x.usuario_id = p.id)));
$$;
grant execute on function privado.ve_prestador(uuid) to authenticated;

create function privado.pode_prestador(ferramenta text, acao text, prestador uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.tem_permissao(ferramenta, acao) and privado.ve_prestador(prestador);
$$;
create function privado.pode_atestado(ocorrencia uuid, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select privado.pode_prestador('prest.atestado', acao, prestador_id)
                   from public.ocorrencias where id = ocorrencia), false);
$$;
grant execute on function privado.pode_prestador(text, text, uuid), privado.pode_atestado(uuid, text) to authenticated;

-- Regras -------------------------------------------------------------------

create function privado.periodo_enviado(prestador uuid, de date, ate date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fechamentos f
                 where f.situacao = 'enviado' and f.inicio <= ate and de <= f.fim);
$$;

create function privado.bloquear_periodo_enviado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  linha jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  antiga jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else linha end;
begin
  if privado.periodo_enviado(null, coalesce(linha ->> 'data', linha ->> 'inicio')::date,
                             coalesce(linha ->> 'data', linha ->> 'fim')::date)
     or privado.periodo_enviado(null, coalesce(antiga ->> 'data', antiga ->> 'inicio')::date,
                             coalesce(antiga ->> 'data', antiga ->> 'fim')::date) then
    raise exception 'Este período já foi enviado à folha. Reabra o fechamento para alterar.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger bloquear_enviado before insert or update or delete on public.registros_diarios
  for each row execute function privado.bloquear_periodo_enviado();
create trigger bloquear_enviado before insert or update or delete on public.ocorrencias
  for each row execute function privado.bloquear_periodo_enviado();

create function privado.conferir_ocorrencia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Sugestões só valem depois de confirmadas por quem pode aprovar.
  if auth.uid() is not null and new.confirmada and (tg_op = 'INSERT' or not old.confirmada
       or new.minutos is distinct from old.minutos)
     and not privado.tem_permissao('prest.ocorrencias', 'aprovar') then
    raise exception 'Sem permissão para confirmar ocorrências.' using errcode = '42501';
  end if;
  if new.excluido_em is null and new.convertida_em is null
     and new.dia_inteiro and new.tipo in ('falta', 'atestado', 'ferias', 'licenca') then
    perform pg_advisory_xact_lock(hashtext(new.prestador_id::text));
    if exists (select 1 from public.ocorrencias o
               where o.prestador_id = new.prestador_id and o.id <> new.id and o.excluido_em is null
                 and o.convertida_em is null and o.dia_inteiro and o.tipo in ('falta', 'atestado', 'ferias', 'licenca')
                 and o.inicio <= new.fim and new.inicio <= o.fim) then
      raise exception 'Já existe falta, atestado, férias ou licença neste dia. Se for uma falta com atestado entregue depois, use "converter em atestado".';
    end if;
  end if;
  return new;
end;
$$;
create trigger conferir before insert or update on public.ocorrencias
  for each row execute function privado.conferir_ocorrencia();

-- A falta permanece no histórico, apontando para o atestado que a substituiu.
create function public.converter_em_atestado(falta uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  f public.ocorrencias;
  novo uuid := gen_random_uuid();
begin
  select * into f from public.ocorrencias where id = falta and tipo = 'falta' and excluido_em is null and convertida_em is null;
  if f.id is null or not coalesce(privado.pode_prestador('prest.ocorrencias', 'editar', f.prestador_id), false) then
    raise exception 'Sem permissão ou falta não encontrada.' using errcode = '42501';
  end if;
  -- Aponta antes de inserir, para a falta deixar de ocupar o dia.
  update public.ocorrencias set convertida_em = novo where id = falta;
  insert into public.ocorrencias (id, prestador_id, tipo, inicio, fim, dia_inteiro, minutos, confirmada, observacao)
  values (novo, f.prestador_id, 'atestado', f.inicio, f.fim, f.dia_inteiro, f.minutos, f.confirmada, f.observacao);
  return novo;
end;
$$;

create function public.salvar_fechamento(de date, ate date, nova_situacao text, resumo jsonb, motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  f public.fechamentos;
begin
  if not coalesce(privado.tem_permissao('prest.fechamento', 'editar'), false) then
    raise exception 'Sem permissão para o fechamento.' using errcode = '42501';
  end if;
  insert into public.fechamentos (inicio, fim) values (de, ate) on conflict (inicio, fim) do nothing;
  select * into f from public.fechamentos where inicio = de and fim = ate for update;
  if f.situacao = 'aberto' and nova_situacao = 'conferido' then
    update public.fechamentos set situacao = 'conferido' where id = f.id;
  elsif f.situacao = 'conferido' and nova_situacao = 'enviado' then
    update public.fechamentos set situacao = 'enviado', versao = f.versao + 1 where id = f.id;
    insert into public.fechamento_versoes (fechamento_id, versao, resumo, motivo_reabertura)
    values (f.id, f.versao + 1, resumo, motivo);
  elsif f.situacao <> 'aberto' and nova_situacao = 'aberto' then
    if not privado.tem_permissao('prest.fechamento', 'aprovar') then
      raise exception 'Reabrir exige a permissão aprovar.' using errcode = '42501';
    end if;
    if f.situacao = 'enviado' and coalesce(length(trim(motivo)), 0) < 5 then
      raise exception 'Informe o motivo da reabertura.';
    end if;
    update public.fechamentos set situacao = 'aberto' where id = f.id;
    insert into public.auditoria (quem, tabela, registro, operacao, depois)
    values (auth.uid(), 'fechamentos', f.id::text, 'UPDATE', jsonb_build_object('motivo_reabertura', motivo));
  else
    raise exception 'O fechamento segue a ordem: aberto, conferido, enviado.';
  end if;
end;
$$;

-- Um pagamento gera uma única conta, na mesma transação. Editar não duplica.
create function public.salvar_pagamento(pagamento uuid, prestador uuid, referencia date, vencimento date,
  total numeric, itens jsonb, diaria boolean, servico text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  conta uuid;
  ferramenta text := case when diaria then 'prest.diarias' else 'prest.pagamentos' end;
  nome_prestador text;
  texto text;
  novo uuid := pagamento;
begin
  if not coalesce(privado.pode_prestador(ferramenta, case when pagamento is null then 'criar' else 'editar' end, prestador), false) then
    raise exception 'Sem permissão para registrar pagamentos.' using errcode = '42501';
  end if;
  if (select sum((i ->> 'valor')::numeric) from jsonb_array_elements(itens) i) is distinct from total then
    raise exception 'A soma da distribuição deve ser igual ao valor pago.';
  end if;
  select nome into nome_prestador from public.prestadores where id = prestador;
  texto := case when diaria then coalesce(servico, 'Diária') else 'Pagamento' end || ' - ' || nome_prestador;
  if novo is null then
    insert into public.lancamentos (tipo, descricao, favorecido, valor, competencia, vencimento, restrito)
    values ('despesa', texto, nome_prestador, total, referencia, vencimento, true) returning id into conta;
    insert into public.pagamentos (prestador_id, referencia, total, lancamento_id, diaria, servico)
    values (prestador, referencia, total, conta, diaria, servico) returning id into novo;
  else
    select lancamento_id into conta from public.pagamentos p where p.id = novo and p.prestador_id = prestador;
    if conta is null then
      raise exception 'Pagamento não encontrado.';
    end if;
    if (select coalesce(sum(valor), 0) from public.baixas where lancamento_id = conta and excluido_em is null) > total then
      raise exception 'O valor já pago na conta é maior. Estorne a baixa antes.';
    end if;
    update public.lancamentos set valor = total, competencia = referencia, vencimento = salvar_pagamento.vencimento,
      descricao = texto where id = conta;
    update public.pagamentos p set referencia = salvar_pagamento.referencia, total = salvar_pagamento.total,
      servico = salvar_pagamento.servico where p.id = novo;
    delete from public.pagamento_itens i where i.pagamento_id = novo;
  end if;
  insert into public.pagamento_itens (pagamento_id, tipo_gasto_id, valor)
  select novo, (i ->> 'tipo')::uuid, (i ->> 'valor')::numeric from jsonb_array_elements(itens) i;
  return novo;
end;
$$;

revoke execute on function public.converter_em_atestado(uuid), public.salvar_fechamento(date, date, text, jsonb, text),
  public.salvar_pagamento(uuid, uuid, date, date, numeric, jsonb, boolean, text) from public, anon;
grant execute on function public.converter_em_atestado(uuid), public.salvar_fechamento(date, date, text, jsonb, text),
  public.salvar_pagamento(uuid, uuid, date, date, numeric, jsonb, boolean, text) to authenticated;

-- RLS, grants e auditoria ---------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['feriados', 'prestadores', 'prestador_sensivel', 'horarios_previstos', 'registros_diarios',
    'ocorrencias', 'atestado_detalhe', 'fechamentos', 'fechamento_versoes', 'tipos_gasto', 'pagamentos', 'pagamento_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['prestadores', 'prestador_sensivel', 'horarios_previstos', 'registros_diarios',
    'ocorrencias', 'atestado_detalhe', 'fechamentos', 'tipos_gasto', 'pagamentos', 'pagamento_itens', 'feriados'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I
                    for each row execute function privado.auditar()', t);
  end loop;
end;
$$;

-- A auditoria identifica as linhas sem coluna "id".
create or replace function privado.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  depois jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  linha jsonb := coalesce(depois, antes);
begin
  insert into public.auditoria (quem, tabela, registro, operacao, antes, depois)
  values (auth.uid(), tg_table_name,
          coalesce(linha ->> 'id', linha ->> 'chave', linha ->> 'prestador_id', linha ->> 'ocorrencia_id',
                   linha ->> 'pagamento_id', linha ->> 'data',
                   concat_ws(':', linha ->> 'usuario_id', linha ->> 'ferramenta_id')),
          tg_op, antes, depois);
  return null;
end;
$$;

grant insert, update on public.prestadores, public.prestador_sensivel, public.horarios_previstos,
  public.registros_diarios, public.ocorrencias, public.atestado_detalhe, public.tipos_gasto to authenticated;
grant insert, delete on public.feriados to authenticated;

create policy ler on public.feriados for select to authenticated using (privado.usuario_ativo());
create policy incluir on public.feriados for insert to authenticated
  with check (privado.tem_permissao('adm.configuracoes', 'criar'));
create policy excluir on public.feriados for delete to authenticated
  using (privado.tem_permissao('adm.configuracoes', 'excluir'));

create policy ler on public.tipos_gasto for select to authenticated using (privado.usuario_ativo());
create policy incluir on public.tipos_gasto for insert to authenticated
  with check (privado.tem_permissao('adm.configuracoes', 'criar'));
create policy alterar on public.tipos_gasto for update to authenticated
  using (privado.tem_permissao('adm.configuracoes', 'editar')) with check (privado.tem_permissao('adm.configuracoes', 'editar'));

-- Qualquer ferramenta de prestadores precisa do nome para funcionar.
create policy ler on public.prestadores for select to authenticated using (
  privado.ve_prestador(id) and (privado.tem_permissao('prest.cadastro', 'ver')
    or privado.tem_permissao('prest.registro', 'ver') or privado.tem_permissao('prest.fechamento', 'ver')
    or privado.tem_permissao('prest.pagamentos', 'ver') or privado.tem_permissao('prest.horario', 'ver')));
create policy incluir on public.prestadores for insert to authenticated
  with check (privado.tem_permissao('prest.cadastro', 'criar'));
create policy alterar on public.prestadores for update to authenticated
  using (privado.pode_prestador('prest.cadastro', 'editar', id))
  with check (privado.tem_permissao('prest.cadastro', 'editar'));

-- CPF, Pix e banco: só quem pode editar o cadastro.
create policy ler on public.prestador_sensivel for select to authenticated
  using (privado.pode_prestador('prest.cadastro', 'editar', prestador_id));
create policy incluir on public.prestador_sensivel for insert to authenticated
  with check (privado.pode_prestador('prest.cadastro', 'editar', prestador_id));
create policy alterar on public.prestador_sensivel for update to authenticated
  using (privado.pode_prestador('prest.cadastro', 'editar', prestador_id))
  with check (privado.pode_prestador('prest.cadastro', 'editar', prestador_id));

create policy ler on public.horarios_previstos for select to authenticated
  using (privado.pode_prestador('prest.horario', 'ver', prestador_id));
create policy incluir on public.horarios_previstos for insert to authenticated
  with check (privado.pode_prestador('prest.horario', 'criar', prestador_id));
create policy alterar on public.horarios_previstos for update to authenticated
  using (privado.pode_prestador('prest.horario', 'editar', prestador_id))
  with check (privado.pode_prestador('prest.horario', 'editar', prestador_id));

create policy ler on public.registros_diarios for select to authenticated
  using (privado.pode_prestador('prest.registro', 'ver', prestador_id));
create policy incluir on public.registros_diarios for insert to authenticated
  with check (privado.pode_prestador('prest.registro', 'criar', prestador_id));
create policy alterar on public.registros_diarios for update to authenticated
  using (privado.pode_prestador('prest.registro', 'editar', prestador_id))
  with check (privado.pode_prestador('prest.registro', 'editar', prestador_id));

create policy ler on public.ocorrencias for select to authenticated
  using (privado.pode_prestador('prest.ocorrencias', 'ver', prestador_id));
create policy incluir on public.ocorrencias for insert to authenticated
  with check (privado.pode_prestador('prest.ocorrencias', 'criar', prestador_id));
create policy alterar on public.ocorrencias for update to authenticated
  using (privado.pode_prestador('prest.ocorrencias', 'editar', prestador_id))
  with check (privado.pode_prestador('prest.ocorrencias', 'editar', prestador_id));

create policy ler on public.atestado_detalhe for select to authenticated
  using (privado.pode_atestado(ocorrencia_id, 'ver'));
create policy incluir on public.atestado_detalhe for insert to authenticated
  with check (privado.pode_atestado(ocorrencia_id, 'criar'));
create policy alterar on public.atestado_detalhe for update to authenticated
  using (privado.pode_atestado(ocorrencia_id, 'editar')) with check (privado.pode_atestado(ocorrencia_id, 'editar'));

create policy ler on public.fechamentos for select to authenticated
  using (privado.tem_permissao('prest.fechamento', 'ver'));
-- O resumo enviado traz todos os prestadores: o perfil "prestador" não o lê.
create policy ler on public.fechamento_versoes for select to authenticated
  using (privado.tem_permissao('prest.fechamento', 'editar'));

create policy ler on public.pagamentos for select to authenticated
  using (privado.pode_prestador(case when diaria then 'prest.diarias' else 'prest.pagamentos' end, 'ver', prestador_id));
create policy ler on public.pagamento_itens for select to authenticated
  using (exists (select 1 from public.pagamentos p where p.id = pagamento_id));

drop policy ler on public.lancamentos;
create policy ler on public.lancamentos for select to authenticated using (
  privado.tem_permissao(privado.ferramenta_do_tipo(tipo), 'ver')
  and (not restrito or privado.tem_permissao('prest.pagamentos', 'ver')));
drop policy alterar on public.lancamentos;
create policy alterar on public.lancamentos for update to authenticated
  using (privado.tem_permissao(privado.ferramenta_do_tipo(tipo), 'editar')
         and (not restrito or privado.tem_permissao('prest.pagamentos', 'editar')))
  with check (privado.tem_permissao(privado.ferramenta_do_tipo(tipo), 'editar'));

-- O prestador vê os próprios pagamentos sem ter acesso às contas: a situação vem daqui.
create function public.situacao_pagamentos() returns table (pagamento uuid, vencimento date, pago numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, l.vencimento,
    coalesce((select sum(b.valor) from public.baixas b where b.lancamento_id = l.id and b.excluido_em is null), 0)
  from public.pagamentos p join public.lancamentos l on l.id = p.lancamento_id
  where privado.pode_prestador(case when p.diaria then 'prest.diarias' else 'prest.pagamentos' end, 'ver', p.prestador_id);
$$;
revoke execute on function public.situacao_pagamentos() from public, anon;
grant execute on function public.situacao_pagamentos() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('atestados', 'atestados', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

create function privado.pode_arquivo_atestado(caminho text, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when split_part(caminho, '/', 1) ~ '^[0-9a-f-]{36}$'
    then privado.pode_atestado(split_part(caminho, '/', 1)::uuid, acao) else false end;
$$;
grant execute on function privado.pode_arquivo_atestado(text, text) to authenticated;

create policy atestados_ler on storage.objects for select to authenticated
  using (bucket_id = 'atestados' and privado.pode_arquivo_atestado(name, 'ver'));
create policy atestados_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'atestados' and privado.pode_arquivo_atestado(name, 'criar'));

insert into public.configuracoes (chave, valor) values ('fechamento_dia_inicio', '1');
alter table public.configuracoes add constraint apuracao_valida check (
  chave <> 'fechamento_dia_inicio'
  or case when valor #>> '{}' ~ '^[0-9]{1,2}$' then (valor #>> '{}')::int between 1 and 28 else false end
);
