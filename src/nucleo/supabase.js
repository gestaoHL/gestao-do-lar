import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { detectSessionInUrl: false } },
);

/** Devolve os dados ou lança um erro com mensagem em português. */
export async function dados(consulta) {
  const { data, error } = await consulta;
  if (!error) return data;
  const corpo = await error.context?.json?.().catch(() => null);
  // P0001 são as regras do próprio banco, já escritas em português.
  const conhecidas = { P0001: error.message, 42501: 'Você não tem permissão para isso.', 23505: 'Já existe um registro igual.' };
  throw new Error(corpo?.erro ?? conhecidas[error.code] ?? 'Não foi possível concluir. Confira sua conexão e tente de novo.');
}
