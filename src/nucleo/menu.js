// Estrutura do menu lateral. Só organiza a navegação: quem decide o acesso é o banco.
const ADMIN = 'administrador';
const GRUPOS = [
  ['', [['/', 'Início']]],
  ['Cadastros', [['/equipe/cadastro', 'Prestadores', 'prest.cadastro'], ['/filhos/perfil', 'Filhos', 'filhos.perfil'],
    ['/contas/carteiras', 'Contas e categorias', 'contas.carteiras'], ['/adm/usuarios', 'Usuários', ADMIN]]],
  ['Financeiro', [['/contas/painel', 'Visão geral', 'contas.painel'], ['/contas/pagar', 'A pagar', 'contas.pagar'],
    ['/contas/receitas', 'Receitas', 'contas.receitas'], ['/contas/recorrentes', 'Recorrentes', 'contas.recorrentes'],
    ['/contas/parcelas', 'Parcelas', 'contas.parcelamentos'], ['/contas/cartoes', 'Cartões', 'contas.cartoes'],
    ['/contas/orcamento', 'Orçamento', 'contas.orcamento'], ['/contas/importar', 'Importar extrato', 'contas.importacao']]],
  ['Equipe', [['/equipe/frequencia', 'Frequência', 'prest.registro'], ['/equipe/fechamento', 'Fechamento', 'prest.fechamento'],
    ['/equipe/pagamentos', 'Pagamentos', 'prest.pagamentos']]],
  ['Filhos', [['/filhos/agenda', 'Agenda', 'filhos.agenda'], ['/filhos/escola', 'Escola', 'filhos.escola'],
    ['/filhos/tarefas', 'Tarefas', 'filhos.tarefas'], ['/filhos/pedagogico', 'Pedagógico', 'filhos.pedagogico'],
    ['/filhos/atividades', 'Atividades', 'filhos.atividades'], ['/filhos/transporte', 'Transporte', 'filhos.transporte'],
    ['/filhos/materiais', 'Materiais', 'filhos.materiais'], ['/filhos/emergencia', 'Emergência', 'filhos.emergencia'],
    ['/filhos/custos', 'Custos', 'filhos.custos']]],
  ['Relatórios', [['/contas/relatorios', 'Relatórios financeiros', 'contas.relatorios'],
    ['/equipe/relatorios', 'Relatórios da equipe', 'prest.relatorios']]],
  ['Sistema', [['/adm/configuracoes', 'Ajustes', ADMIN], ['/adm/auditoria', 'Auditoria', ADMIN],
    ['/adm/backup', 'Backup', ADMIN], ['/conta', 'Minha conta']]],
];

/** pode(ferramenta) responde se a pessoa vê a ferramenta. */
export const menuDe = (pode, administrador) => GRUPOS.map(([grupo, itens]) => ({
  grupo,
  itens: itens.filter(([, , f]) => !f || (f === ADMIN ? administrador : pode(f)))
    .map(([rota, nome]) => ({ rota, nome })),
})).filter((g) => g.itens.length);

/** Item da tela atual. A rota de um módulo (ex.: /contas) vale pelo primeiro item liberado dele. */
export function localizar(menu, caminho) {
  const todos = menu.flatMap((g) => g.itens.map((i) => ({ ...i, grupo: g.grupo })));
  const exato = todos.find((i) => i.rota === caminho);
  if (exato || caminho === '/') return exato;
  const modulo = `/${caminho.split('/')[1]}/`;
  // A ordem dos grupos põe Cadastros antes; o padrão do módulo é a tela de trabalho.
  return todos.find((i) => i.grupo !== 'Cadastros' && i.rota.startsWith(modulo)) ?? todos.find((i) => i.rota.startsWith(modulo));
}
