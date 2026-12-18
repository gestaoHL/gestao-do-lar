import '@fontsource-variable/atkinson-hyperlegible-next';
import './estilos/base.css';
import { el } from './componentes/dom.js';
import * as acesso from './modulos/acesso.js';
import * as adm from './modulos/administracao.js';
import { telaBackup } from './modulos/backup.js';
import { telaContas } from './modulos/contas.js';
import { telaEquipe } from './modulos/equipe.js';
import { telaFilhos } from './modulos/filhos.js';
import { telaConta, telaInicio } from './modulos/inicio.js';
import { localizar, menuDe } from './nucleo/menu.js';
import { lerRota, podeFazer, telaPara } from './nucleo/regras.js';
import { vigiarInatividade } from './nucleo/sessao.js';
import { dados, supabase } from './nucleo/supabase.js';

const raiz = document.getElementById('app');
const VENCIDA = 'Sua sessão terminou por falta de uso. Entre novamente.';
let desenho = 0;
let pararVigia = () => {};
let aviso = '';

if (localStorage.getItem('tema')) document.documentElement.dataset.tema = localStorage.getItem('tema');

function alternarTema() {
  const escuro = document.documentElement.dataset.tema === 'escuro';
  document.documentElement.dataset.tema = escuro ? 'claro' : 'escuro';
  localStorage.setItem('tema', document.documentElement.dataset.tema);
}

function moldura(eu, caminho, conteudo) {
  const menu = menuDe((f) => podeFazer(eu.perfil, eu.permissoes, f, 'ver'), eu.perfil.papel === 'administrador');
  const atual = localizar(menu, caminho);
  const no = el('div', { class: 'moldura' });
  const abrir = (sim) => {
    no.classList.toggle('menu-aberto', sim);
    botao.setAttribute('aria-expanded', String(sim));
  };
  const botao = el('button', { type: 'button', class: 'abrir-menu', 'aria-expanded': 'false', 'aria-controls': 'menu',
    onclick: () => abrir(!no.classList.contains('menu-aberto')) }, 'Menu');
  no.append(
    el('nav', { class: 'lateral', id: 'menu', 'aria-label': 'Principal', onclick: (e) => e.target.closest('a') && abrir(false) },
      el('p', { class: 'marca-produto' }, 'Gestão da casa'),
      menu.map(({ grupo, itens }) => {
        const links = itens.map((i) => el('a', { href: `#${i.rota}`, 'aria-current': atual?.rota === i.rota && 'page' }, i.nome));
        // Ficam abertos os cadastros e o grupo da tela atual, para o menu caber na altura.
        return grupo ? el('details', { open: grupo === 'Cadastros' || grupo === atual?.grupo }, el('summary', {}, grupo), links) : links;
      })),
    el('div', { class: 'fundo-menu', onclick: () => abrir(false) }),
    el('header', { class: 'topo' }, botao,
      el('p', { class: 'trilha' }, atual?.grupo ? `${atual.grupo} / ${atual.nome}` : atual?.nome ?? ''),
      el('button', { type: 'button', class: 'discreto', onclick: alternarTema }, 'Tema'),
      el('a', { class: 'usuario', href: '#/conta' }, eu.perfil.nome),
      el('button', { type: 'button', class: 'discreto', onclick: acesso.sair }, 'Sair')),
    el('main', { class: 'conteudo' }, conteudo));
  return no;
}

async function conteudoDa(rota, eu) {
  if (rota.caminho === '/conta') return telaConta(eu);
  const pode = (f, acao) => podeFazer(eu.perfil, eu.permissoes, f, acao);
  if (rota.caminho.startsWith('/contas')) return telaContas(rota, pode, desenhar);
  if (rota.caminho.startsWith('/equipe')) return telaEquipe(rota, pode, desenhar);
  if (rota.caminho.startsWith('/filhos')) return telaFilhos(rota, pode, desenhar);
  if (rota.caminho.startsWith('/adm')) {
    if (eu.perfil.papel !== 'administrador') {
      return [el('h1', {}, 'Sem permissão'), el('p', {}, 'Esta área é só do administrador.')];
    }
    const id = rota.parametros.get('id');
    let tela;
    const aba = rota.caminho;
    if (aba === '/adm/auditoria') tela = adm.telaAuditoria();
    else if (aba === '/adm/backup') tela = telaBackup();
    else if (aba === '/adm/configuracoes') tela = adm.telaConfiguracoes(desenhar);
    else tela = id ? adm.telaUsuario(id, eu.id, desenhar) : adm.telaUsuarios();
    return tela;
  }
  return telaInicio(eu, pode, desenhar);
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

// Aplicativo instalável: o service worker guarda só os arquivos da própria página.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
