// Fotografa as telas principais com dados fictícios, no computador e no celular.
// Uso: node testes/tela/fotos.js   (imprime a pasta das imagens)
import { apagarUsuarios, sql } from '../apoio/local.js';
import { pasta } from './navegador.js';
import { entrarComoAdmin } from './sessao.js';

const dominio = 'fotos-tela.test';
const limpar = () => sql(`delete from public.lancamentos where descricao like '%(foto)';
  delete from public.categorias where nome like '%(foto)';
  delete from public.contas_financeiras where nome like '%(foto)';`);
limpar();
sql(`insert into public.contas_financeiras (nome, tipo, saldo_inicial) values ('Banco (foto)', 'banco', 5200), ('Dinheiro (foto)', 'dinheiro', 300);
  insert into public.categorias (nome, tipo) values ('Moradia (foto)', 'despesa'), ('Escola (foto)', 'despesa');
  insert into public.lancamentos (tipo, descricao, valor, competencia, vencimento, categoria_id)
  select 'despesa', d || ' (foto)', v, date_trunc('month', current_date), current_date + p,
    (select id from public.categorias where nome = c || ' (foto)')
  from (values ('Aluguel', 1800, -3, 'Moradia'), ('Energia', 240.5, 2, 'Moradia'), ('Internet', 119.9, 6, 'Moradia'),
    ('Mensalidade', 950, 12, 'Escola')) t(d, v, p, c);`);

const n = await entrarComoAdmin(dominio, 'Pessoa Exemplo');
try {
  for (const [nome, rota, tituloEsperado] of [['inicio', '#/', 'Olá, Pessoa Exemplo'], ['visao', '#/contas/painel', 'Visão geral'],
    ['pagar', '#/contas/pagar', 'A pagar'], ['cadastro', '#/equipe/cadastro', 'Prestadores'], ['frequencia', '#/equipe/frequencia', 'Frequência'],
    ['filhos', '#/filhos/agenda', 'Agenda']]) {
    await n.ir(rota);
    await n.titulo(tituloEsperado);
    await n.esperar(500);
    await n.foto(`erp-${nome}`, 1440, 900);
  }
  await n.ir('#/contas/pagar');
  await n.titulo('A pagar');
  await n.js(`document.querySelector('.recolhido summary').click()`);
  await n.foto('erp-form', 1440, 900);
  await n.ir('#/contas/painel');
  await n.titulo('Visão geral');
  await n.foto('erp-celular', 390, 844);
  await n.js(`document.querySelector('.abrir-menu').click()`);
  await n.foto('erp-celular-menu', 390, 844);
  console.log(pasta);
} finally {
  console.log('Erros no console:', n.problemas.length ? n.problemas : 'nenhum');
  n.fechar();
  apagarUsuarios(dominio);
  limpar();
}
