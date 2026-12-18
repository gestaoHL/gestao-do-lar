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
  throw new Error(corpo?.erro ?? 'Não foi possível concluir. Confira sua conexão e tente de novo.');
}
