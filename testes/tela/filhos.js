// Percurso de Filhos: cadastro, agenda com conflito, recesso e custo ligado a Contas.
import { apagarUsuarios, sql } from '../apoio/local.js';
import { entrarComoAdmin } from './sessao.js';

const dominio = 'filhos-tela.test';
const limpar = () => {
  sql(`begin;
    create temp table c on commit drop as select lancamento_id from public.custos_filhos
      where filho_id in (select id from public.filhos where nome like '%(tela)');
    delete from public.custos_filhos where lancamento_id in (select lancamento_id from c);
    delete from public.lancamentos where id in (select lancamento_id from c);
    delete from public.filhos where nome like '%(tela)';
    delete from public.recessos where nome like '%(tela)';
    commit;`);
  apagarUsuarios(dominio);
};
limpar();
const n = await entrarComoAdmin(dominio, 'Pessoa Filhos');
const { texto, abrir, preencher, clicar, ir, foto, problemas, ate } = n;
const passo = (t) => console.log('OK', t);

async function compromisso(titulo, inicio, fim) {
  await ir('#/filhos/agenda?v=dia&d=2026-03-02');
  await texto('Novo compromisso');
  await abrir('Novo compromisso');
  await preencher('Título', titulo);
  await preencher('Começa', inicio);
  await preencher('Termina', fim);
  await clicar('Adicionar');
  await texto(`${inicio} ${titulo}`);
}

try {
  await ir('#/filhos/perfil');
  await texto('Cadastrar filho');
  await abrir('Cadastrar filho');
  await preencher('Nome', 'Criança (tela)');
  await clicar('Adicionar');
  await ate(`[...document.querySelectorAll('.lista span')].some((s) => s.textContent === 'Criança (tela)')`, 'filho');
  passo('cadastro');

  await compromisso('Natação (tela)', '15:00', '16:00');
  await compromisso('Inglês (tela)', '15:30', '16:30');
  await texto('(mesmo filho)');
  await foto('filhos-agenda');
  passo('agenda avisa conflito');

  await ir('#/filhos/custos');
  await texto('Lançar custo');
  await abrir('Lançar custo');
  await preencher('Descrição', 'Mensalidade (tela)');
  await preencher('Valor', '500,00');
  await clicar('Lançar e gerar conta');
  await texto('Total lançado: R$ 500,00');
  passo('custo gera conta');
  await ir('#/filhos/emergencia');
  await texto('Preencher ficha');
  await abrir('Preencher ficha');
  await preencher('Alergias', 'Nenhuma conhecida (fictício)');
  await clicar('Adicionar');
  await texto('Ficha de emergência');
  passo('ficha de emergência');
  for (const aba of ['escola', 'tarefas', 'pedagogico', 'atividades', 'transporte', 'materiais']) {
    await ir(`#/filhos/${aba}`);
    await ate(`!!document.querySelector('.recolhido') && location.hash === '#/filhos/${aba}'`, aba);
  }
  passo('demais abas abrem');
} finally {
  console.log('Erros no console:', problemas.length ? problemas : 'nenhum');
  if (problemas.length) process.exitCode = 1;
  n.fechar();
  limpar();
}
