-- Contas da casa: lançamentos, baixas, recorrências, parcelamentos, carteiras e anexos.

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo text not null check (tipo in ('despesa', 'receita')),
  exige_comprovante boolean not null default false,
  ativa boolean not null default true,
  unique (nome, tipo)
);

create table public.contas_financeiras (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo text not null check (tipo in ('banco', 'dinheiro')),
  saldo_inicial numeric(14,2) not null default 0,
  ativa boolean not null default true
);

create table public.recorrencias (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  valor numeric(14,2) not null check (valor > 0),
  estimado boolean not null default false
);

create table public.parcelamentos (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  total numeric(14,2) not null check (total > 0)
);

create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('despesa', 'receita')),
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  favorecido text check (length(favorecido) <= 120),
  categoria_id uuid references public.categorias,
  valor numeric(14,2) not null check (valor > 0),
  competencia date not null check (extract(day from competencia) = 1),
  vencimento date not null,
  forma_pagamento text check (forma_pagamento in ('pix', 'boleto', 'cartao', 'dinheiro', 'debito', 'transferencia')),
  codigo_pagamento text check (length(codigo_pagamento) <= 1000),
  responsavel text check (length(responsavel) <= 120),
  observacoes text check (length(observacoes) <= 2000),
  previsto boolean not null default false,
  cancelado boolean not null default false,
  excluido_em timestamptz,
  recorrencia_id uuid references public.recorrencias,
  parcelamento_id uuid references public.parcelamentos,
  parcela int,
  criado_em timestamptz not null default now()
);
create index on public.lancamentos (tipo, vencimento) where excluido_em is null;

create table public.baixas (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references public.lancamentos,
  conta_id uuid not null references public.contas_financeiras,
  pago_em date not null,
  valor numeric(14,2) not null check (valor > 0),
  multa numeric(14,2) not null default 0 check (multa >= 0),
  juros numeric(14,2) not null default 0 check (juros >= 0),
  desconto numeric(14,2) not null default 0 check (desconto >= 0),
  excluido_em timestamptz
);
create index on public.baixas (lancamento_id);

create table public.transferencias (
  id uuid primary key default gen_random_uuid(),
  origem_id uuid not null references public.contas_financeiras,
  destino_id uuid not null references public.contas_financeiras,
  valor numeric(14,2) not null check (valor > 0),
  data date not null,
  excluido_em timestamptz,
  check (origem_id <> destino_id)
);

create table public.anexos (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references public.lancamentos,
  tipo text not null check (tipo in ('boleto', 'comprovante', 'outro')),
  nome text not null check (length(nome) <= 200),
  caminho text not null unique,
  criado_em timestamptz not null default now(),
  check (caminho like lancamento_id::text || '/%')
);

-- Permissões ---------------------------------------------------------------

create function privado.ferramenta_do_tipo(tipo text) returns text
language sql immutable set search_path = '' as $$
  select case tipo when 'despesa' then 'contas.pagar' else 'contas.receitas' end;
$$;

create function privado.pode_lancamento(lancamento uuid, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select privado.tem_permissao(privado.ferramenta_do_tipo(tipo), acao)
                   from public.lancamentos where id = lancamento), false);
$$;

create function privado.ve_alguma_conta() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(bool_or(privado.tem_permissao(id, 'ver')), false)
  from public.ferramentas where modulo_id = 'contas';
$$;

grant execute on function privado.ferramenta_do_tipo(text), privado.pode_lancamento(uuid, text),
  privado.ve_alguma_conta() to authenticated;

-- Regras -------------------------------------------------------------------

create function privado.proteger_exclusao_lancamento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.excluido_em is distinct from old.excluido_em
     and not privado.tem_permissao(privado.ferramenta_do_tipo(old.tipo), 'excluir') then
    raise exception 'Sem permissão para excluir.' using errcode = '42501';
  end if;
  if new.tipo <> old.tipo then
    raise exception 'O tipo do lançamento não muda.';
  end if;
  return new;
end;
$$;
create trigger proteger_exclusao before update on public.lancamentos
  for each row execute function privado.proteger_exclusao_lancamento();

create function privado.conferir_baixa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.lancamentos;
  pago numeric(14,2);
begin
  if new.excluido_em is not null then
    return new;
  end if;
  select * into l from public.lancamentos where id = new.lancamento_id for update;
  if l.cancelado or l.excluido_em is not null then
    raise exception 'Este lançamento foi cancelado ou excluído.';
  end if;
  select coalesce(sum(valor), 0) into pago from public.baixas
  where lancamento_id = l.id and excluido_em is null and id <> new.id;
  if pago + new.valor > l.valor then
    raise exception 'O pagamento passa do valor da conta.';
  end if;
  if pago + new.valor = l.valor
     and exists (select 1 from public.categorias c where c.id = l.categoria_id and c.exige_comprovante)
     and not exists (select 1 from public.anexos a where a.lancamento_id = l.id and a.tipo = 'comprovante') then
    raise exception 'Esta categoria exige o comprovante. Anexe antes de quitar.';
  end if;
  return new;
end;
$$;
create trigger conferir before insert or update on public.baixas
  for each row execute function privado.conferir_baixa();

create view public.lancamentos_situacao with (security_invoker = true) as
select l.*, coalesce(b.pago, 0)::numeric(14,2) as pago,
  case
    when l.cancelado then 'cancelada'
    when coalesce(b.pago, 0) >= l.valor then 'paga'
    when coalesce(b.pago, 0) > 0 then 'parcial'
    when l.previsto then 'prevista'
    else 'aberta'
  end as situacao
from public.lancamentos l
left join (
  select lancamento_id, sum(valor) as pago from public.baixas where excluido_em is null group by lancamento_id
) b on b.lancamento_id = l.id
where l.excluido_em is null;

create function public.saldos() returns table (id uuid, nome text, tipo text, saldo numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(privado.tem_permissao('contas.carteiras', 'ver')
                  or privado.tem_permissao('contas.painel', 'ver'), false) then
    raise exception 'Sem permissão para ver os saldos.' using errcode = '42501';
  end if;
  return query
  select c.id, c.nome, c.tipo, (c.saldo_inicial
    + coalesce((select sum(case l.tipo when 'receita' then 1 else -1 end * (b.valor + b.multa + b.juros - b.desconto))
                from public.baixas b join public.lancamentos l on l.id = b.lancamento_id
                where b.conta_id = c.id and b.excluido_em is null and l.excluido_em is null), 0)
    + coalesce((select sum(t.valor) from public.transferencias t where t.destino_id = c.id and t.excluido_em is null), 0)
    - coalesce((select sum(t.valor) from public.transferencias t where t.origem_id = c.id and t.excluido_em is null), 0))::numeric(14,2)
  from public.contas_financeiras c where c.ativa order by c.nome;
end;
$$;

-- Operações em várias linhas ----------------------------------------------

create function public.criar_parcelamento(descricao text, favorecido text, categoria uuid, total numeric, parcelas jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  novo uuid;
begin
  if not coalesce(privado.tem_permissao('contas.parcelamentos', 'criar'), false) then
    raise exception 'Sem permissão para parcelar.' using errcode = '42501';
  end if;
  if (select sum((p ->> 'valor')::numeric) from jsonb_array_elements(parcelas) p) is distinct from total then
    raise exception 'A soma das parcelas difere do total.';
  end if;
  insert into public.parcelamentos (descricao, total) values (descricao, total) returning id into novo;
  insert into public.lancamentos (tipo, descricao, favorecido, categoria_id, valor, competencia, vencimento, parcelamento_id, parcela)
  select 'despesa', criar_parcelamento.descricao, criar_parcelamento.favorecido, categoria, (p ->> 'valor')::numeric,
    date_trunc('month', (p ->> 'vencimento')::date)::date, (p ->> 'vencimento')::date, novo, n
  from jsonb_array_elements(parcelas) with ordinality as x(p, n);
  return novo;
end;
$$;

create function public.criar_recorrencia(descricao text, favorecido text, categoria uuid, valor numeric,
  estimado boolean, vencimentos date[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  nova uuid;
begin
  if not coalesce(privado.tem_permissao('contas.recorrentes', 'criar'), false) then
    raise exception 'Sem permissão para criar recorrentes.' using errcode = '42501';
  end if;
  if coalesce(cardinality(vencimentos), 0) not between 1 and 60 then
    raise exception 'Informe de 1 a 60 vencimentos.';
  end if;
  insert into public.recorrencias (descricao, valor, estimado) values (descricao, valor, estimado) returning id into nova;
  insert into public.lancamentos (tipo, descricao, favorecido, categoria_id, valor, competencia, vencimento, previsto, recorrencia_id)
  select 'despesa', criar_recorrencia.descricao, criar_recorrencia.favorecido, categoria, criar_recorrencia.valor,
    date_trunc('month', v)::date, v, criar_recorrencia.estimado, nova
  from unnest(vencimentos) v;
  return nova;
end;
$$;

-- "Este e os próximos": só os que ainda não têm pagamento.
create function public.alterar_serie(lancamento uuid, nova_descricao text, novo_valor numeric, cancelar boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  base public.lancamentos;
begin
  if not coalesce(privado.tem_permissao('contas.recorrentes', 'editar'), false) then
    raise exception 'Sem permissão para alterar recorrentes.' using errcode = '42501';
  end if;
  select * into base from public.lancamentos where id = lancamento;
  if base.recorrencia_id is null then
    raise exception 'Este lançamento não é recorrente.';
  end if;
  update public.recorrencias set descricao = nova_descricao, valor = novo_valor where id = base.recorrencia_id;
  update public.lancamentos l set descricao = nova_descricao, valor = novo_valor, cancelado = cancelar
  where l.recorrencia_id = base.recorrencia_id and l.vencimento >= base.vencimento and l.excluido_em is null
    and not exists (select 1 from public.baixas b where b.lancamento_id = l.id and b.excluido_em is null);
end;
$$;

revoke execute on function public.saldos(), public.criar_parcelamento(text, text, uuid, numeric, jsonb),
  public.criar_recorrencia(text, text, uuid, numeric, boolean, date[]),
  public.alterar_serie(uuid, text, numeric, boolean) from public, anon;
grant execute on function public.saldos(), public.criar_parcelamento(text, text, uuid, numeric, jsonb),
  public.criar_recorrencia(text, text, uuid, numeric, boolean, date[]),
  public.alterar_serie(uuid, text, numeric, boolean) to authenticated;

-- RLS, grants e auditoria ---------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['categorias', 'contas_financeiras', 'recorrencias', 'parcelamentos', 'lancamentos',
                           'baixas', 'transferencias', 'anexos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create trigger auditar after insert or update or delete on public.%I
                    for each row execute function privado.auditar()', t);
  end loop;
end;
$$;
revoke all on public.lancamentos_situacao from anon, authenticated;
grant select on public.lancamentos_situacao to authenticated;
grant insert, update on public.categorias, public.contas_financeiras, public.lancamentos,
  public.baixas, public.transferencias to authenticated;
grant insert on public.anexos to authenticated;

create policy ler on public.categorias for select to authenticated using (privado.ve_alguma_conta());
create policy incluir on public.categorias for insert to authenticated
  with check (privado.tem_permissao('contas.pagar', 'criar'));
create policy alterar on public.categorias for update to authenticated
  using (privado.tem_permissao('contas.pagar', 'editar')) with check (privado.tem_permissao('contas.pagar', 'editar'));

create policy ler on public.contas_financeiras for select to authenticated using (privado.ve_alguma_conta());
create policy incluir on public.contas_financeiras for insert to authenticated
  with check (privado.tem_permissao('contas.carteiras', 'criar'));
create policy alterar on public.contas_financeiras for update to authenticated
  using (privado.tem_permissao('contas.carteiras', 'editar')) with check (privado.tem_permissao('contas.carteiras', 'editar'));

create policy ler on public.transferencias for select to authenticated
  using (privado.tem_permissao('contas.carteiras', 'ver'));
create policy incluir on public.transferencias for insert to authenticated
  with check (privado.tem_permissao('contas.carteiras', 'criar'));
create policy alterar on public.transferencias for update to authenticated
  using (privado.tem_permissao('contas.carteiras', 'excluir')) with check (privado.tem_permissao('contas.carteiras', 'excluir'));

create policy ler on public.recorrencias for select to authenticated
  using (privado.tem_permissao('contas.recorrentes', 'ver'));
create policy ler on public.parcelamentos for select to authenticated
  using (privado.tem_permissao('contas.parcelamentos', 'ver'));

create policy ler on public.lancamentos for select to authenticated
  using (privado.tem_permissao(privado.ferramenta_do_tipo(tipo), 'ver'));
create policy incluir on public.lancamentos for insert to authenticated
  with check (privado.tem_permissao(privado.ferramenta_do_tipo(tipo), 'criar'));
create policy alterar on public.lancamentos for update to authenticated
  using (privado.tem_permissao(privado.ferramenta_do_tipo(tipo), 'editar'))
  with check (privado.tem_permissao(privado.ferramenta_do_tipo(tipo), 'editar'));

create policy ler on public.baixas for select to authenticated
  using (privado.pode_lancamento(lancamento_id, 'ver'));
create policy incluir on public.baixas for insert to authenticated
  with check (privado.pode_lancamento(lancamento_id, 'editar'));
create policy alterar on public.baixas for update to authenticated
  using (privado.pode_lancamento(lancamento_id, 'excluir')) with check (privado.pode_lancamento(lancamento_id, 'excluir'));

create policy ler on public.anexos for select to authenticated
  using (privado.pode_lancamento(lancamento_id, 'ver'));
create policy incluir on public.anexos for insert to authenticated
  with check (privado.pode_lancamento(lancamento_id, 'editar'));

-- Arquivos -------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

create function privado.pode_arquivo(caminho text, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when split_part(caminho, '/', 1) ~ '^[0-9a-f-]{36}$'
    then privado.pode_lancamento(split_part(caminho, '/', 1)::uuid, acao) else false end;
$$;
grant execute on function privado.pode_arquivo(text, text) to authenticated;

create policy anexos_ler on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and privado.pode_arquivo(name, 'ver'));
create policy anexos_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and privado.pode_arquivo(name, 'editar'));
