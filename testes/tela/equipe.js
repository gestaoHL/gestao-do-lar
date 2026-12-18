// Percurso de Prestadores: cadastro, horário, registro, ocorrências, fechamento e pagamento.
import { apagarUsuarios, sql } from '../apoio/local.js';
import { entrarComoAdmin } from './sessao.js';

const dominio = 'equipe-tela.test';
const limpar = () => {
  sql(`begin;
    delete from public.fechamento_versoes; delete from public.fechamentos;
    delete from public.atestado_detalhe; delete from public.ocorrencias; delete from public.registros_diarios;
    delete from public.horarios_previstos;
    create temp table c on commit drop as select lancamento_id from public.pagamentos;
    delete from public.pagamento_itens; delete from public.pagamentos;
    delete from public.lancamentos where id in (select lancamento_id from c);
    delete from public.prestadores where nome like '%(tela)';
    commit;`);
  apagarUsuarios(dominio);
};
limpar();
const n = await entrarComoAdmin(dominio, 'Pessoa Equipe');
const { js, texto, abrir, preencher, clicar, ir, foto, problemas, ate } = n;
const passo = (t) => console.log('OK', t);
const marcar = (rotulo, valor) => js(`document.querySelector('[aria-label="${rotulo}"]').value = '${valor}'`);

try {
  await ir('#/equipe/cadastro');
  await texto('Cadastrar pessoa');
  await abrir('Cadastrar pessoa');
  await preencher('Nome', 'Prestadora (tela)');
  await clicar('Salvar cadastro');
  await ate(`[...document.querySelectorAll('a')].some((a) => a.textContent === 'Prestadora (tela)')`, 'cadastro');
  await clicar('Prestadora (tela)');
  await texto('Horário previsto');
  await abrir('Novo horário (meses anteriores não mudam)');
  for (const dia of ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']) {
    await marcar(`${dia}: entrada`, '08:00');
    await marcar(`${dia}: saída`, '17:00');
  }
  await preencher('Vale a partir de', '2026-01-01');
  await clicar('Salvar horário');
  await texto('Desde 01/01/2026');
  passo('cadastro e horário');

  await ir('#/equipe/frequencia?mes=2026-03&dia=2026-03-02');
  await texto('previsto 08:00 às 17:00');
  await clicar('Dia normal');
  await texto('Realizado: 08:00 às 17:00');
  passo('dia normal com um toque');
  await ir('#/equipe/frequencia?mes=2026-03&dia=2026-03-03');
  await texto('03/03/2026');
  await abrir('Lançar horários diferentes');
  await preencher('Entrada', '08:12');
  await clicar('Salvar horários');
  await texto('Registrar atraso de 00:12');
  await clicar('Registrar atraso de 00:12');
  await texto('Atraso 00:12 Excluir');
  passo('atraso sugerido e confirmado');
  await ir('#/equipe/frequencia?mes=2026-03&dia=2026-03-04');
  await texto('04/03/2026');
  await abrir('Nova ocorrência');
  await clicar('Registrar ocorrência');
  await texto('Falta não justificada');
  await clicar('Converter em atestado');
  await clicar('Confirmar: converter em atestado?');
  await texto('Motivo e anexo');
  passo('falta convertida em atestado');
  await foto('equipe-frequencia');

  await ir('#/equipe/pagamentos?mes=2026-03');
  await texto('Novo pagamento');
  await abrir('Novo pagamento');
  await preencher('INSS', '331,69');
  await preencher('FGTS', '224,00');
  await preencher('Valor pago', '555,69');
  await clicar('Registrar pagamento');
  await texto('Prestadora (tela) R$ 555,69');
  passo('pagamento distribuído gera conta');

  await ir('#/equipe/fechamento?mes=2026-03');
  await texto('Dias de atestado 1');
  await texto('Atrasos 00:12');
  await clicar('Marcar como conferido');
  await clicar('Confirmar: marcar como conferido?');
  await texto('Situação: conferido');
  await clicar('Enviar à folha e bloquear');
  await clicar('Confirmar: enviar à folha e bloquear?');
  await texto('enviado à folha, versão 1');
  passo('fechamento enviado');
  await ir('#/equipe/frequencia?mes=2026-03&dia=2026-03-05');
  await texto('05/03/2026');
  await clicar('Dia normal');
  await texto('já foi enviado à folha');
  passo('período bloqueado');
} finally {
  console.log('Erros no console:', problemas.filter((p) => !p.includes('400')).length ? problemas : 'nenhum');
  n.fechar();
  limpar();
}
