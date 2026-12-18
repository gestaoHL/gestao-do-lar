// Trocar de tela não pode repetir as consultas feitas em fila (sessão e permissões).
// O perfil é relido em paralelo com os dados, para a desativação valer na hora.
import { apagarUsuarios } from '../apoio/local.js';
import { entrarComoAdmin } from './sessao.js';

const dominio = 'desempenho-tela.test';
const n = await entrarComoAdmin(dominio, 'Pessoa Desempenho');
const chamadas = () => n.js(`performance.getEntriesByType('resource').map((r) => new URL(r.name))
  .filter((u) => u.port === '54321').map((u) => u.pathname.split('/').pop())`);
try {
  await n.ir('#/contas/pagar');
  await n.titulo('A pagar');
  await n.esperar(1500);
  await n.js('performance.clearResourceTimings()');
  await n.js(`location.hash = '#/contas/receitas'`);
  await n.titulo('Receitas');
  await n.esperar(1500);
  const feitas = await chamadas();
  const repetidas = feitas.filter((c) => ['permissoes', 'registrar_atividade', 'user'].includes(c));
  console.log('chamadas ao trocar de tela:', feitas.join(', '));
  if (repetidas.length) throw new Error(`Buscou de novo: ${repetidas.join(', ')}`);
  console.log('OK troca de tela busca só os dados');
} finally {
  console.log('Erros no console:', n.problemas.length ? n.problemas : 'nenhum');
  n.fechar();
  apagarUsuarios(dominio);
}
