// Percurso da Fase 5: cartão, orçamento, importação, relatórios e avisos.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apagarUsuarios, sql } from '../apoio/local.js';
import { pasta } from './navegador.js';
import { entrarComoAdmin } from './sessao.js';

const dominio = 'extras-tela.test';
const limpar = () => {
  sql(`begin;
    create temp table c on commit drop as select id from public.lancamentos where descricao like '%(x)%';
    delete from public.extrato_itens where lancamento_id in (select id from c);
    delete from public.baixas where lancamento_id in (select id from c);
    delete from public.lancamentos where id in (select id from c);
    delete from public.orcamentos where categoria_id in (select id from public.categorias where nome like '%(x)%');
    delete from public.categorias where nome like '%(x)%';
    delete from public.cartoes where nome like '%(x)%';
    delete from public.contas_financeiras where nome like '%(x)%';
    insert into public.categorias (nome, tipo) values ('Casa (x)', 'despesa');
    insert into public.contas_financeiras (nome, tipo, saldo_inicial) values ('Banco (x)', 'banco', 1000);
    commit;`);
  apagarUsuarios(dominio);
};
limpar();
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const csv = join(pasta, 'extrato.csv');
writeFileSync(csv, `Data;Descrição;Valor\n${hoje.split('-').reverse().join('/')};Padaria (x);-12,34\n`, 'utf8');

const n = await entrarComoAdmin(dominio, 'Pessoa Extras');
const { texto, abrir, preencher, clicar, anexar, ir, problemas, js } = n;
const passo = (t) => console.log('OK', t);

try {
  await ir('#/contas/cartoes');
  await texto('Novo cartão');
  await abrir('Novo cartão');
  await preencher('Nome do cartão', 'Cartão (x)');
  await preencher('4 últimos', '0000');
  await preencher('Dia do fechamento', '25');
  await preencher('Dia do vencimento', '5');
  await clicar('Cadastrar cartão');
  await texto('Nova compra');
  await abrir('Nova compra');
  await preencher('Descrição', 'Compra (x)');
  await preencher('Valor total', '100,00');
  await preencher('Parcelas', '2');
  await preencher('Categoria', await js(`[...document.querySelectorAll('option')].find((o) => o.textContent === 'Casa (x)').value`));
  await clicar('Lançar compra');
  await texto('Falta R$ 50,00');
  await js(`document.querySelector('.lista details summary').click()`);
  await clicar('Pagar fatura');
  await texto('Paga');
  passo('cartão, compra parcelada e fatura');

  await ir('#/contas/orcamento');
  await texto('Definir limite');
  await abrir('Definir limite');
  await preencher('Limite mensal', '10,00');
  await clicar('Salvar limite');
  await texto('de R$ 10,00');
  passo('orçamento');

  await ir('#/contas/importar');
  await texto('Ver prévia');
  await anexar('Arquivo OFX', csv);
  await clicar('Ver prévia');
  await texto('1 lançamentos no arquivo');
  await clicar('Importar os marcados');
  await texto('Ver prévia');
  await n.esperar(1000);
  await anexar('Arquivo OFX', csv);
  await clicar('Ver prévia');
  await texto('Já importado');
  passo('importação com bloqueio de duplicidade');

  await ir('#/contas/relatorios');
  await texto('Fluxo mês a mês');
  await texto('Casa (x)');
  await clicar('Baixar XLSX');
  await n.esperar(800);
  passo('relatório e XLSX');
  await ir('#/equipe/relatorios');
  await texto('Baixar XLSX');
  await ir('#/');
  await texto('Faça o backup do mês');
  passo('painel inicial e avisos');
} finally {
  console.log('Erros no console:', problemas.length ? problemas : 'nenhum');
  if (problemas.length) process.exitCode = 1;
  n.fechar();
  limpar();
  sql(`delete from public.categorias where nome = 'Casa (x)'; delete from public.contas_financeiras where nome = 'Banco (x)';`);
}
