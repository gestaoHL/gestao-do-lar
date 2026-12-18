import { el } from '../componentes/dom.js';
import { podeFazer } from '../nucleo/regras.js';
import { dados, supabase } from '../nucleo/supabase.js';

export async function telaInicio(eu) {
  const [modulos, ferramentas] = await Promise.all([
    dados(supabase.from('modulos').select().neq('id', 'adm').order('ordem')),
    dados(supabase.from('ferramentas').select().order('id')),
  ]);
  const blocos = modulos.map((m) => {
    const liberadas = ferramentas.filter((f) => f.modulo_id === m.id && podeFazer(eu.perfil, eu.permissoes, f.id, 'ver'));
    return liberadas.length > 0 && el('section', {}, el('h2', {}, m.nome),
      el('ul', { class: 'lista' }, liberadas.map((f) => el('li', {}, f.nome))));
  }).filter(Boolean);
  return [
    el('h1', {}, `Olá, ${eu.perfil.nome}`),
    blocos.length
      ? el('p', {}, 'Estas são as ferramentas liberadas para você. As telas chegam nas próximas fases.')
      : el('p', {}, 'Nenhuma ferramenta foi liberada ainda. Fale com o administrador.'),
    ...blocos,
  ];
}

export function telaConta(eu, sair) {
  return [
    el('h1', {}, 'Minha conta'),
    el('p', {}, eu.perfil.nome),
    eu.temDuasEtapas
      ? el('p', {}, 'A verificação em duas etapas está ativa.')
      : el('a', { class: 'botao', href: '#/conta/duas-etapas' }, 'Ativar verificação em duas etapas'),
    el('button', { type: 'button', onclick: sair }, 'Sair'),
  ];
}
