-- Acesso: duas etapas também para quem as ativou, convites e perfil-modelo.

-- Ativo, com sessão válida e com duas etapas se for administrador ou se as tiver ativado.
create or replace function privado.usuario_ativo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis p
    where p.id = auth.uid()
      and p.ativo
      and (
        auth.jwt() ->> 'aal' = 'aal2'
        or (p.papel <> 'administrador' and not exists (
              select 1 from auth.mfa_factors f
              where f.user_id = p.id and f.status = 'verified'))
      )
  ) and privado.sessao_valida();
$$;

-- Consulta da própria permissão (usada pela Edge Function de convites).
create function public.pode(ferramenta text, acao text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select coalesce(privado.tem_permissao(ferramenta, acao), false);
$$;

-- O perfil é criado pelo próprio administrador, para a auditoria registrar quem convidou.
create function public.criar_perfil(usuario uuid, nome text, papel text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(privado.tem_permissao('adm.usuarios', 'criar'), false) then
    raise exception 'Sem permissão para criar usuários.' using errcode = '42501';
  end if;
  insert into public.perfis (id, nome, papel)
  values (criar_perfil.usuario, criar_perfil.nome, criar_perfil.papel);
end;
$$;

create function public.aplicar_modelo(usuario uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(privado.tem_permissao('adm.usuarios', 'editar'), false)
     or aplicar_modelo.usuario = auth.uid() then
    raise exception 'Sem permissão para alterar este usuário.' using errcode = '42501';
  end if;
  delete from public.permissoes p where p.usuario_id = aplicar_modelo.usuario;
  insert into public.permissoes (usuario_id, ferramenta_id, ver, criar, editar, excluir, aprovar)
  select u.id, m.ferramenta_id, m.ver, m.criar, m.editar, m.excluir, m.aprovar
  from public.perfis u
  join public.perfil_modelo_permissoes m on m.papel = u.papel
  where u.id = aplicar_modelo.usuario;
end;
$$;

revoke execute on function public.pode(text, text), public.criar_perfil(uuid, text, text),
  public.aplicar_modelo(uuid) from public, anon;
grant execute on function public.pode(text, text), public.criar_perfil(uuid, text, text),
  public.aplicar_modelo(uuid) to authenticated;

-- Um valor inválido aqui bloquearia o acesso de todos.
alter table public.configuracoes add constraint inatividade_valida check (
  chave <> 'sessao_inatividade_minutos'
  or case when valor #>> '{}' ~ '^[0-9]{1,3}$' then (valor #>> '{}')::int between 5 and 480 else false end
);
