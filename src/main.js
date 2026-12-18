import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/bricolage-grotesque';
import './estilos/base.css';
import { el } from './componentes/dom.js';
import * as acesso from './modulos/acesso.js';
import * as adm from './modulos/administracao.js';
import { telaConta, telaInicio } from './modulos/inicio.js';
import { lerRota, telaPara } from './nucleo/regras.js';
import { vigiarInatividade } from './nucleo/sessao.js';
import { dados, supabase } from './nucleo/supabase.js';

const raiz = document.getElementById('app');
const VENCIDA = 'Sua sessão terminou por falta de uso. Entre novamente.';
let desenho = 0;
let pararVigia = () => {};
let aviso = '';

if (localStorage.getItem('tema')) document.documentElement.dataset.tema = localStorage.getItem('tema');

function alternarTema() {
  const atual = document.documentElement.dataset.tema;
  const escuro = atual ? atual === 'escuro' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.tema = escuro ? 'claro' : 'escuro';
  localStorage.setItem('tema', document.documentElement.dataset.tema);
}

function moldura(eu, caminho, conteudo) {
  const itens = [['/', 'Início'],
    ...(eu.perfil.papel === 'administrador'
      ? [['/adm/usuarios', 'Usuários'], ['/adm/auditoria', 'Auditoria'], ['/adm/configuracoes', 'Ajustes']]
      : []),
    ['/conta', 'Conta']];
  return el('div', { class: 'moldura' },
    el('nav', { 'aria-label': 'Principal' },
      itens.map(([rota, nome]) => el('a', { href: `#${rota}`, 'aria-current': caminho === rota && 'page' }, nome)),
      el('button', { type: 'button', class: 'discreto', onclick: alternarTema }, 'Tema')),
    el('main', {}, conteudo));
}

async function conteudoDa(rota, eu) {
  if (rota.caminho === '/conta') return telaConta(eu, acesso.sair);
  if (rota.caminho.startsWith('/adm/') && eu.perfil.papel !== 'administrador') {
    return [el('h1', {}, 'Sem permissão'), el('p', {}, 'Esta área é só do administrador.')];
  }
  if (rota.caminho === '/adm/usuarios') {
    const id = rota.parametros.get('id');
    return id ? adm.telaUsuario(id, eu.id, desenhar) : adm.telaUsuarios();
  }
  if (rota.caminho === '/adm/auditoria') return adm.telaAuditoria();
  if (rota.caminho === '/adm/configuracoes') return adm.telaConfiguracoes();
  return telaInicio(eu);
}

async function montar() {
  const rota = lerRota(location.hash);
  if (rota.caminho === '/ativar') return acesso.telaAtivar(rota.parametros);

  const { session } = await dados(supabase.auth.getSession());
  if (!session) {
    pararVigia();
    return acesso.telaEntrar(aviso);
  }
  if (!await dados(supabase.rpc('registrar_atividade'))) {
    aviso = VENCIDA;
    await acesso.sair();
    return acesso.telaEntrar(aviso);
  }
  aviso = '';
  const [perfis, aal] = await Promise.all([
    dados(supabase.from('perfis').select().eq('id', session.user.id)),
    dados(supabase.auth.mfa.getAuthenticatorAssuranceLevel()),
  ]);
  const perfil = perfis[0];
  const tela = telaPara({ sessao: session, perfil, aal });

  if (tela === 'sem-acesso') return acesso.telaBloqueio('Sem acesso', 'Este usuário não tem perfil. Fale com o administrador.');
  if (tela === 'desativado') return acesso.telaBloqueio('Acesso desativado', 'Seu acesso foi desativado pelo administrador.');
  if (tela === 'confirmar-codigo') return acesso.telaConfirmarCodigo(desenhar);
  if (acesso.precisaDefinirSenha()) return acesso.telaDefinirSenha(desenhar);
  if (tela === 'cadastrar-codigo') return acesso.telaCadastrarCodigo(desenhar);

  pararVigia();
  pararVigia = vigiarInatividade(async () => {
    aviso = VENCIDA;
    await acesso.sair();
  });
  const temDuasEtapas = aal.nextLevel === 'aal2';
  if (rota.caminho === '/conta/duas-etapas' && !temDuasEtapas) {
    return acesso.telaCadastrarCodigo(() => { location.hash = '#/conta'; });
  }
  const permissoes = await dados(supabase.from('permissoes').select().eq('usuario_id', session.user.id));
  const eu = { id: session.user.id, perfil, permissoes, temDuasEtapas };
  return moldura(eu, rota.caminho, await conteudoDa(rota, eu));
}

async function desenhar() {
  const vez = ++desenho;
  let tela;
  try {
    tela = await montar();
  } catch (e) {
    tela = el('main', { class: 'cartao' }, el('h1', {}, 'Algo deu errado'), el('p', { role: 'alert' }, e.message),
      el('button', { type: 'button', onclick: desenhar }, 'Tentar de novo'),
      el('button', { type: 'button', class: 'discreto', onclick: acesso.sair }, 'Sair'));
  }
  if (vez === desenho) raiz.replaceChildren(tela);
}

addEventListener('hashchange', desenhar);
// Só entrada e saída redesenham. O adiamento evita chamar o Supabase de dentro do próprio aviso.
let usuarioAtual;
supabase.auth.onAuthStateChange((_evento, sessao) => {
  const id = sessao?.user.id ?? null;
  if (id !== usuarioAtual) {
    usuarioAtual = id;
    setTimeout(desenhar);
  }
});
