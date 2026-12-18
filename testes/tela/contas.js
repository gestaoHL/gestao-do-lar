// Percurso de Contas: carteira, conta a pagar com comprovante, estorno, parcelas e recorrentes.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apagarUsuarios, clienteSecreto, codigoTotp, sql } from '../apoio/local.js';
import { abrirNavegador, pasta } from './navegador.js';

const dominio = 'contas-tela.test';
const senha = 'senha-ficticia-123456';
const limpar = () => {
  sql(`begin;
    delete from public.baixas where lancamento_id in (select id from public.lancamentos where descricao like '%(tela)' and restrito = false);
    delete from public.anexos where lancamento_id in (select id from public.lancamentos where descricao like '%(tela)' and restrito = false);
    delete from public.lancamentos where descricao like '%(tela)' and restrito = false;
    delete from public.recorrencias where descricao like '%(tela)';
    delete from public.parcelamentos where descricao like '%(tela)';
    delete from public.contas_financeiras where nome like '%(tela)';
    commit;`);
  apagarUsuarios(dominio);
};
limpar();
const criado = await clienteSecreto().auth.admin.createUser({ email: `admin@${dominio}`, password: senha, email_confirm: true });
if (criado.error) throw criado.error;
sql(`insert into public.perfis (id, nome, papel) values ('${criado.data.user.id}', 'Pessoa Contas', 'administrador')`);
const comprovante = join(pasta, 'comprovante.png');
writeFileSync(comprovante, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmMIQAAAABJRU5ErkJggg==', 'base64'));

const n = await abrirNavegador();
const { js, ate, titulo, preencher, clicar, foto, anexar, ir, problemas } = n;
const passo = (t) => console.log('OK', t);
const texto = (t) => ate(`document.body.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(t)})`, t);
const abrir = (rotulo) => js(`[...document.querySelectorAll('summary')].find((s) => s.textContent === ${JSON.stringify(rotulo)}).click()`);

try {
  await ir('');
  await titulo('Gestão da casa');
  await preencher('E-mail', `admin@${dominio}`);
  await preencher('Senha', senha);
  await clicar('Entrar');
  await titulo('Ative as duas etapas');
  await preencher('Código', codigoTotp(await js(`document.querySelector('code').textContent`)));
  await clicar('Ativar');
  await titulo('Olá, Pessoa Contas');

  await ir('#/contas/carteiras');
  await texto('Nova conta ou dinheiro');
  await abrir('Nova conta ou dinheiro');
  await preencher('Nome da conta', 'Banco (tela)');
  await preencher('Saldo inicial', '1.000,00');
  await clicar('Criar');
  await texto('Banco (tela) R$ 1.000,00');
  passo('carteira criada');

  await ir('#/contas/pagar');
  await texto('Nova conta a pagar');
  await abrir('Nova conta a pagar');
  await preencher('Descrição', 'Internet (tela)');
  await preencher('Valor', '119,90');
  await clicar('Salvar');
  await texto('Internet (tela) R$ 119,90');
  await clicar('Internet (tela)');
  await texto('Registrar pagamento');
  await foto('contas-pagar');
  await anexar('Comprovante', comprovante);
  await clicar('Registrar pagamento');
  await texto('R$ 119,90, Paga');
  await texto('comprovante: comprovante.png');
  passo('pagamento com comprovante');
  await clicar('Estornar');
  await clicar('Confirmar: estornar?');
  await texto('R$ 119,90, Em aberto');
  passo('estorno');

  await ir('#/contas/parcelas');
  await texto('Gerar parcelas');
  await preencher('Descrição', 'Sofá (tela)');
  await preencher('Valor total', '100,00');
  await preencher('Número de parcelas', '3');
  await clicar('Gerar parcelas');
  await texto('Sofá (tela) R$ 100,00');
  passo('parcelamento');

  await ir('#/contas/recorrentes');
  await texto('Gerar lançamentos');
  await preencher('Descrição', 'Água (tela)');
  await preencher('Valor mensal', '80');
  await clicar('Gerar lançamentos');
  await texto('Água (tela) R$ 80,00');
  passo('recorrência');

  await ir('#/contas/painel');
  await texto('Projeção para 30 dias');
  await texto('Gasto do mês por categoria');
  await foto('contas-painel');
  passo('painel');
  const valores = sql(`select string_agg(valor::text, ',' order by vencimento) from public.lancamentos where descricao = 'Sofá (tela)'`);
  if (valores !== '33.33,33.33,33.34') throw new Error(`parcelas erradas: ${valores}`);
} finally {
  console.log('Erros no console:', problemas.length ? problemas : 'nenhum');
  if (problemas.length) process.exitCode = 1;
  n.fechar();
  limpar();
}
