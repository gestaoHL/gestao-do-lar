-- Permite à tela parada saber que a sessão venceu, sem renovar o prazo.
create function public.sessao_ativa() returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.sessao_valida();
$$;
revoke execute on function public.sessao_ativa() from public, anon;
grant execute on function public.sessao_ativa() to authenticated;
