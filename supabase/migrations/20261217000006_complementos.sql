-- Cartões, orçamento, importação de extrato e preferências de alerta.

create table public.cartoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  final4 text not null check (final4 ~ '^[0-9]{4}$'),
  dia_fechamento int not null check (dia_fechamento between 1 and 28),
  dia_vencimento int not null check (dia_vencimento between 1 and 28),
  ativo boolean not null default true
);

-- Cada parcela é uma despesa no mês da fatura; pagar a fatura só dá baixa (sem despesa nova).
alter table public.lancamentos
  add column cartao_id uuid references public.cartoes,
  add column data_compra date,
  add column fatura date;

create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  categoria_id uuid not null unique references public.categorias,
  limite numeric(14,2) not null check (limite > 0)
);

create table public.extrato_itens (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas_financeiras,
  identificador text not null check (length(identificador) <= 500),
  data date not null,
  valor numeric(14,2) not null,
  descricao text,
  lancamento_id uuid not null references public.lancamentos,
  criado_em timestamptz not null default now(),
  unique (conta_id, identificador)
);

create table public.alerta_preferencias (
  usuario_id uuid not null default auth.uid() references public.perfis on delete cascade,
  tipo text not null check (tipo in ('contas', 'tarefas', 'autorizacoes')),
  dias int not null check (dias between 0 and 90),
  primary key (usuario_id, tipo)
);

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
  end as situacao, l.restrito, l.cartao_id, l.data_compra, l.fatura
from public.lancamentos l
left join (
  select lancamento_id, sum(valor) as pago from public.baixas where excluido_em is null group by lancamento_id
) b on b.lancamento_id = l.id
where l.excluido_em is null;

create function public.criar_compra(cartao uuid, descricao text, categoria uuid, data_compra date, parcelas jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  quantidade int := jsonb_array_length(parcelas);
begin
  if not coalesce(privado.tem_permissao('contas.cartoes', 'criar'), false) then
    raise exception 'Sem permissão para lançar no cartão.' using errcode = '42501';
  end if;
  if quantidade not between 1 and 48 then
    raise exception 'Informe de 1 a 48 parcelas.';
  end if;
  insert into public.lancamentos (tipo, descricao, categoria_id, valor, competencia, vencimento, forma_pagamento,
    cartao_id, data_compra, fatura, parcela)
  select 'despesa', criar_compra.descricao || case when quantidade > 1 then ' (' || n || '/' || quantidade || ')' else '' end,
    categoria, (p ->> 'valor')::numeric, (p ->> 'fatura')::date, (p ->> 'vencimento')::date, 'cartao',
    cartao, criar_compra.data_compra, (p ->> 'fatura')::date, n
  from jsonb_array_elements(parcelas) with ordinality as x(p, n);
end;
$$;

-- Quita todas as parcelas da fatura numa única transação.
create function public.pagar_fatura(cartao uuid, mes date, conta uuid, pago_em date)
returns numeric language plpgsql security definer set search_path = '' as $$
declare
  total numeric(14,2) := 0;
  l record;
begin
  if not coalesce(privado.tem_permissao('contas.cartoes', 'editar')
                  and privado.tem_permissao('contas.pagar', 'editar'), false) then
    raise exception 'Sem permissão para pagar faturas.' using errcode = '42501';
  end if;
  for l in
    select x.id, x.valor - coalesce((select sum(b.valor) from public.baixas b
                                     where b.lancamento_id = x.id and b.excluido_em is null), 0) as falta
    from public.lancamentos x
    where x.cartao_id = cartao and x.fatura = mes and x.excluido_em is null and not x.cancelado
  loop
    if l.falta > 0 then
      insert into public.baixas (lancamento_id, conta_id, pago_em, valor) values (l.id, conta, pago_em, l.falta);
      total := total + l.falta;
    end if;
  end loop;
  if total = 0 then
    raise exception 'Não há valor em aberto nesta fatura.';
  end if;
  return total;
end;
$$;

-- Baixa um lançamento existente ou cria um novo; o identificador impede importar duas vezes.
create function public.importar_item(conta uuid, identificador text, data date, valor numeric, descricao text, lancamento uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  alvo uuid := lancamento;
  especie text := case when valor < 0 then 'despesa' else 'receita' end;
begin
  if not coalesce(privado.tem_permissao('contas.importacao', 'criar'), false)
     or not coalesce(privado.tem_permissao(privado.ferramenta_do_tipo(especie), 'editar'), false) then
    raise exception 'Sem permissão para importar.' using errcode = '42501';
  end if;
  if exists (select 1 from public.extrato_itens i where i.conta_id = conta and i.identificador = importar_item.identificador) then
    raise exception 'Este lançamento do extrato já foi importado.';
  end if;
  if alvo is null then
    insert into public.lancamentos (tipo, descricao, valor, competencia, vencimento)
    values (especie, coalesce(nullif(left(descricao, 200), ''), 'Importado do extrato'), abs(valor),
            date_trunc('month', data)::date, data) returning id into alvo;
  elsif not exists (select 1 from public.lancamentos l where l.id = alvo and l.tipo = especie and not l.restrito) then
    raise exception 'Lançamento incompatível com o item do extrato.';
  end if;
  insert into public.baixas (lancamento_id, conta_id, pago_em, valor) values (alvo, conta, data, abs(valor));
  insert into public.extrato_itens (conta_id, identificador, data, valor, descricao, lancamento_id)
  values (conta, identificador, data, valor, descricao, alvo);
end;
$$;

revoke execute on function public.criar_compra(uuid, text, uuid, date, jsonb), public.pagar_fatura(uuid, date, uuid, date),
  public.importar_item(uuid, text, date, numeric, text, uuid) from public, anon;
grant execute on function public.criar_compra(uuid, text, uuid, date, jsonb), public.pagar_fatura(uuid, date, uuid, date),
  public.importar_item(uuid, text, date, numeric, text, uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['cartoes', 'orcamentos', 'extrato_itens', 'alerta_preferencias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['cartoes', 'orcamentos', 'extrato_itens'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I
                    for each row execute function privado.auditar()', t);
  end loop;
end;
$$;
grant insert, update on public.cartoes to authenticated;
grant insert, update, delete on public.orcamentos, public.alerta_preferencias to authenticated;

create policy ler on public.cartoes for select to authenticated using (privado.tem_permissao('contas.cartoes', 'ver'));
create policy incluir on public.cartoes for insert to authenticated with check (privado.tem_permissao('contas.cartoes', 'criar'));
create policy alterar on public.cartoes for update to authenticated
  using (privado.tem_permissao('contas.cartoes', 'editar')) with check (privado.tem_permissao('contas.cartoes', 'editar'));

create policy ler on public.orcamentos for select to authenticated
  using (privado.tem_permissao('contas.orcamento', 'ver') or privado.tem_permissao('contas.painel', 'ver'));
create policy incluir on public.orcamentos for insert to authenticated with check (privado.tem_permissao('contas.orcamento', 'criar'));
create policy alterar on public.orcamentos for update to authenticated
  using (privado.tem_permissao('contas.orcamento', 'editar')) with check (privado.tem_permissao('contas.orcamento', 'editar'));
create policy excluir on public.orcamentos for delete to authenticated using (privado.tem_permissao('contas.orcamento', 'excluir'));

create policy ler on public.extrato_itens for select to authenticated using (privado.tem_permissao('contas.importacao', 'ver'));

create policy proprio on public.alerta_preferencias for all to authenticated
  using (usuario_id = auth.uid() and privado.usuario_ativo())
  with check (usuario_id = auth.uid() and privado.usuario_ativo());

insert into public.configuracoes (chave, valor) values ('ultimo_backup', 'null');
