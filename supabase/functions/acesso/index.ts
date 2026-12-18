// Convites e redefinição de senha por link, sem depender de e-mail.
// Só administradores com duas etapas: quem decide é o banco (public.pode), com o token de quem chamou.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const papeis = ['administrador', 'gestor', 'cuidador', 'prestador', 'consulta'];

function chave(plural: string, singular: string): string {
  const lista = Deno.env.get(plural);
  return lista ? JSON.parse(lista).default : Deno.env.get(singular)!;
}

const responder = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return responder(405, { erro: 'Método não aceito.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const semSessao = { auth: { persistSession: false, autoRefreshToken: false } };
  const autorizacao = req.headers.get('Authorization') ?? '';
  const quemChama = createClient(url, chave('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_PUBLISHABLE_KEY'), {
    ...semSessao,
    global: { headers: { Authorization: autorizacao } },
  });

  const corpo = await req.json().catch(() => null);
  const acao = corpo?.acao;
  if (acao !== 'convidar' && acao !== 'redefinir') return responder(400, { erro: 'Pedido inválido.' });

  const permissao = await quemChama.rpc('pode', {
    ferramenta: 'adm.usuarios',
    acao: acao === 'convidar' ? 'criar' : 'editar',
  });
  if (permissao.data !== true) return responder(403, { erro: 'Sem permissão. Entre com as duas etapas.' });

  const secreto = createClient(url, chave('SUPABASE_SECRET_KEYS', 'SUPABASE_SECRET_KEY'), semSessao);

  if (acao === 'convidar') {
    const email = String(corpo.email ?? '').trim().toLowerCase();
    const nome = String(corpo.nome ?? '').trim();
    const papel = String(corpo.papel ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !nome || nome.length > 120 || !papeis.includes(papel)) {
      return responder(400, { erro: 'Confira o nome, o e-mail e o perfil.' });
    }
    const link = await secreto.auth.admin.generateLink({ type: 'invite', email });
    if (link.error) {
      return link.error.code === 'email_exists'
        ? responder(409, { erro: 'Já existe um usuário com este e-mail.' })
        : responder(500, { erro: 'Não foi possível criar o convite. Tente de novo.' });
    }
    const perfil = await quemChama.rpc('criar_perfil', { usuario: link.data.user.id, nome, papel });
    if (perfil.error) {
      // Desfaz só o usuário criado agora, para não sobrar conta sem perfil.
      await secreto.auth.admin.deleteUser(link.data.user.id);
      return responder(500, { erro: 'Não foi possível criar o perfil. Tente de novo.' });
    }
    return responder(200, { token: link.data.properties.hashed_token, tipo: 'invite' });
  }

  const eu = await quemChama.auth.getUser(autorizacao.replace(/^Bearer /i, ''));
  const alvo = String(corpo.usuario_id ?? '');
  if (eu.error || alvo === eu.data.user.id) {
    return responder(403, { erro: 'Peça a outro administrador para redefinir a sua senha.' });
  }
  const usuario = await secreto.auth.admin.getUserById(alvo);
  if (usuario.error) return responder(404, { erro: 'Usuário não encontrado.' });
  const link = await secreto.auth.admin.generateLink({ type: 'recovery', email: usuario.data.user.email! });
  if (link.error) return responder(500, { erro: 'Não foi possível gerar o link. Tente de novo.' });
  return responder(200, { token: link.data.properties.hashed_token, tipo: 'recovery' });
});
