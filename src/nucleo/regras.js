// Regras de tela, sem DOM nem rede. A segurança de verdade está no banco (RLS).

export function lerRota(hash) {
  const [caminho, consulta = ''] = hash.replace(/^#/, '').split('?');
  return { caminho: caminho || '/', parametros: new URLSearchParams(consulta) };
}

export function telaPara({ sessao, perfil, aal }) {
  if (!sessao) return 'entrar';
  if (!perfil) return 'sem-acesso';
  if (!perfil.ativo) return 'desativado';
  if (aal.currentLevel !== 'aal2') {
    if (aal.nextLevel === 'aal2') return 'confirmar-codigo';
    if (perfil.papel === 'administrador') return 'cadastrar-codigo';
  }
  return 'app';
}

export function podeFazer(perfil, linhas, ferramenta, acao) {
  if (perfil.papel === 'administrador') return true;
  if (ferramenta.startsWith('adm.')) return false;
  return linhas.some((l) => l.ferramenta_id === ferramenta && l[acao] === true);
}

export function montarLink(base, { token, tipo }) {
  return `${base}#/ativar?${new URLSearchParams({ tipo, t: token })}`;
}

const formatoDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export const dataHora = (iso) => formatoDataHora.format(new Date(iso)).replace(',', '');
