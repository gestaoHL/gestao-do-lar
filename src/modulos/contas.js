// Contas da casa. Cada ação é conferida de novo no banco.
import { baixarArquivo, confirmar, dataBr, enviarArquivo, grade, hoje, indicadores, painel as caixa, lista, recolhido } from '../componentes/comuns.js';
import { campo, el, formulario, selecao } from '../componentes/dom.js';
import * as extra from './complementos.js';
import { centavos, moeda, paraBanco } from '../calculos/dinheiro.js';
import { dividirParcelas } from '../calculos/parcelas.js';
import { datasMensais, diaUtil } from '../calculos/recorrencia.js';
import { dados, supabase } from '../nucleo/supabase.js';

const FORMAS = [['', 'Não informada'], ['pix', 'Pix'], ['boleto', 'Boleto'], ['cartao', 'Cartão'],
  ['debito', 'Débito automático'], ['transferencia', 'Transferência'], ['dinheiro', 'Dinheiro']];
const SITUACOES = { prevista: 'Prevista', aberta: 'Em aberto', parcial: 'Paga em parte', paga: 'Paga', cancelada: 'Cancelada' };
const ABAS = [['painel', 'Visão geral', 'contas.painel'], ['pagar', 'A pagar', 'contas.pagar'],
  ['receitas', 'Receitas', 'contas.receitas'], ['recorrentes', 'Recorrentes', 'contas.recorrentes'],
  ['parcelas', 'Parcelas', 'contas.parcelamentos'], ['carteiras', 'Contas e categorias', 'contas.carteiras'],
  ['cartoes', 'Cartões', 'contas.cartoes'], ['orcamento', 'Orçamento', 'contas.orcamento'],
  ['importar', 'Importar extrato', 'contas.importacao'], ['relatorios', 'Relatórios financeiros', 'contas.relatorios']];

const falta = (l) => centavos(l.valor) - centavos(l.pago);
const vencida = (l) => (l.situacao === 'aberta' || l.situacao === 'parcial' || l.situacao === 'prevista') && l.vencimento < hoje();
const emAberto = (l) => l.situacao !== 'paga' && l.situacao !== 'cancelada';
const somar = (linhas, valor) => linhas.reduce((s, l) => s + valor(l), 0);
const dinheiro = (rotulo, atributos = {}) => campo(rotulo, { inputmode: 'decimal', autocomplete: 'off', ...atributos });

async function categoriasDe(tipo) {
  const linhas = await dados(supabase.from('categorias').select().eq('tipo', tipo).eq('ativa', true).order('nome'));
  return [['', 'Sem categoria'], ...linhas.map((c) => [c.id, c.nome])];
}

function item(l) {
  const atrasada = vencida(l);
  const rota = l.tipo === 'despesa' ? 'pagar' : 'receitas';
  return el('li', { class: atrasada && 'atrasada' },
    el('a', { href: `#/contas/${rota}?id=${l.id}` }, l.descricao),
    el('b', {}, moeda(centavos(l.valor))),
    el('small', {}, `${atrasada ? 'Vencida em' : 'Vence'} ${dataBr(l.vencimento)}, ${SITUACOES[l.situacao]}`));
}

async function painel() {
  const limite = (dias) => new Date(Date.parse(`${hoje()}T00:00:00Z`) + dias * 864e5).toISOString().slice(0, 10);
  const mes = hoje().slice(0, 7);
  const [linhas, saldos, categorias] = await Promise.all([
    dados(supabase.from('lancamentos_situacao').select().order('vencimento')),
    supabase.rpc('saldos').then((r) => r.data ?? []),
    dados(supabase.from('categorias').select('id, nome')),
  ]);
  const abertas = linhas.filter(emAberto);
  const despesas = abertas.filter((l) => l.tipo === 'despesa');
  const atrasadas = despesas.filter(vencida);
  const ate = (dias) => despesas.filter((l) => l.vencimento >= hoje() && l.vencimento <= limite(dias));
  const porCategoria = {};
  linhas.filter((l) => l.tipo === 'despesa' && l.situacao !== 'cancelada' && l.competencia.startsWith(mes))
    .forEach((l) => { porCategoria[l.categoria_id] = (porCategoria[l.categoria_id] ?? 0) + centavos(l.valor); });
  const nomes = Object.fromEntries(categorias.map((c) => [c.id, c.nome]));
  const orcado = await extra.comparacaoDeOrcamento(mes);
  const saldoTotal = somar(saldos, (s) => centavos(s.saldo));
  const futuro = abertas.filter((l) => l.vencimento <= limite(30));
  const projecao = saldoTotal + somar(futuro, (l) => (l.tipo === 'receita' ? falta(l) : -falta(l)));
  const indicador = (titulo, contas, tom) => [titulo, moeda(somar(contas, falta)), `${contas.length} conta(s)`, tom];

  return [
    indicadores([
      ['Saldo em contas', moeda(saldoTotal)],
      ['Projeção para 30 dias', moeda(projecao), null, projecao < 0 && 'alerta'],
      indicador('Vencidas', atrasadas, atrasadas.length > 0 && 'alerta'),
      indicador('Próximos 7 dias', ate(7)),
      indicador('Próximos 30 dias', ate(30)),
    ]),
    grade(
      atrasadas.length > 0 && caixa('Contas vencidas', lista(atrasadas.map(item))),
      saldos.length > 0 && caixa('Saldos', lista(saldos.map((s) => el('li', {}, el('span', {}, s.nome), el('b', {}, moeda(centavos(s.saldo))))))),
      orcado.length > 0 && caixa('Orçamento do mês', lista(orcado)),
      caixa('Gasto do mês por categoria', lista(Object.entries(porCategoria).sort((a, b) => b[1] - a[1]).map(([id, v]) =>
        el('li', {}, el('span', {}, nomes[id] ?? 'Sem categoria'), el('b', {}, moeda(v)))), 'Nenhuma despesa neste mês.')),
    ),
  ];
}

async function formularioNovo(tipo, recarregar) {
  const descricao = campo('Descrição', { required: true, maxlength: 200 });
  const favorecido = campo(tipo === 'despesa' ? 'Para quem' : 'De quem', { maxlength: 120 });
  const valor = dinheiro('Valor', { required: true });
  const vencimento = campo('Vencimento', { type: 'date', required: true, value: hoje() });
  const competencia = campo('Mês de competência', { type: 'month', required: true, value: hoje().slice(0, 7) });
  const categoria = selecao('Categoria', await categoriasDe(tipo), '');
  const forma = selecao('Forma de pagamento', FORMAS, '');
  const codigo = campo('Linha digitável ou Pix copia e cola', { maxlength: 1000 });
  const responsavel = campo('Responsável', { maxlength: 120 });
  return formulario('Salvar', async () => {
    await dados(supabase.from('lancamentos').insert({
      tipo,
      descricao: descricao.entrada.value.trim(),
      favorecido: favorecido.entrada.value.trim() || null,
      valor: paraBanco(centavos(valor.entrada.value)),
      vencimento: vencimento.entrada.value,
      competencia: `${competencia.entrada.value}-01`,
      categoria_id: categoria.entrada.value || null,
      forma_pagamento: forma.entrada.value || null,
      codigo_pagamento: codigo.entrada.value.trim() || null,
      responsavel: responsavel.entrada.value.trim() || null,
    }));
    recarregar();
  }, descricao.no, valor.no, vencimento.no, competencia.no, categoria.no, favorecido.no, forma.no, codigo.no, responsavel.no);
}

async function listagem(tipo, parametros, recarregar) {
  const mes = parametros.get('mes') ?? hoje().slice(0, 7);
  const [ano, numero] = mes.split('-').map(Number);
  const fim = new Date(Date.UTC(ano, numero, 0)).toISOString().slice(0, 10);
  const todas = await dados(supabase.from('lancamentos_situacao').select().eq('tipo', tipo).lte('vencimento', fim).order('vencimento'));
  // O mês escolhido e tudo o que ficou para trás sem quitar.
  const visiveis = todas.filter((l) => l.vencimento >= `${mes}-01` || emAberto(l));
  const seletor = campo('Mês', { type: 'month', value: mes });
  seletor.entrada.addEventListener('change', () => {
    location.hash = `#/contas/${tipo === 'despesa' ? 'pagar' : 'receitas'}?mes=${seletor.entrada.value}`;
  });
  return [
    recolhido(tipo === 'despesa' ? 'Nova conta a pagar' : 'Nova receita', await formularioNovo(tipo, recarregar)),
    seletor.no,
    el('p', {}, `Falta ${tipo === 'despesa' ? 'pagar' : 'receber'}: ${moeda(somar(visiveis.filter(emAberto), falta))}`),
    lista(visiveis.map(item), 'Nada neste mês.'),
  ];
}

async function detalhe(id, recarregar) {
  const [l] = await dados(supabase.from('lancamentos_situacao').select().eq('id', id));
  if (!l) return [el('p', {}, 'Lançamento não encontrado ou sem permissão.')];
  const [baixas, anexos, carteiras] = await Promise.all([
    dados(supabase.from('baixas').select().eq('lancamento_id', id).is('excluido_em', null).order('pago_em')),
    dados(supabase.from('anexos').select().eq('lancamento_id', id).order('criado_em')),
    dados(supabase.from('contas_financeiras').select().eq('ativa', true).order('nome')),
  ]);
  const receita = l.tipo === 'receita';

  const anexar = async (arquivo, tipo) => {
    const caminho = await enviarArquivo('anexos', id, arquivo);
    await dados(supabase.from('anexos').insert({ lancamento_id: id, tipo, nome: arquivo.name.slice(-200), caminho }));
  };

  let pagar = null;
  if (emAberto(l)) {
    const carteira = selecao(receita ? 'Entrou em' : 'Saiu de', carteiras.map((c) => [c.id, c.nome]), carteiras[0]?.id);
    const quando = campo(receita ? 'Recebido em' : 'Pago em', { type: 'date', required: true, value: hoje() });
    const valor = dinheiro('Valor quitado', { required: true, value: paraBanco(falta(l)).replace('.', ',') });
    const multa = dinheiro('Multa', { value: '0,00' });
    const juros = dinheiro('Juros', { value: '0,00' });
    const desconto = dinheiro('Desconto', { value: '0,00' });
    const foto = campo('Comprovante (foto ou PDF)', { type: 'file', accept: 'image/*,application/pdf' });
    pagar = carteiras.length === 0
      ? el('p', {}, 'Cadastre uma conta ou o dinheiro em Cadastros, Contas e categorias, para registrar pagamentos.')
      : formulario(receita ? 'Registrar recebimento' : 'Registrar pagamento', async () => {
        if (foto.entrada.files[0]) await anexar(foto.entrada.files[0], 'comprovante');
        await dados(supabase.from('baixas').insert({
          lancamento_id: id,
          conta_id: carteira.entrada.value,
          pago_em: quando.entrada.value,
          valor: paraBanco(centavos(valor.entrada.value)),
          multa: paraBanco(centavos(multa.entrada.value || '0')),
          juros: paraBanco(centavos(juros.entrada.value || '0')),
          desconto: paraBanco(centavos(desconto.entrada.value || '0')),
        }));
        recarregar();
      }, valor.no, quando.no, carteira.no, foto.no, recolhido('Multa, juros ou desconto', multa.no, juros.no, desconto.no));
  }

  const descricao = campo('Descrição', { required: true, maxlength: 200, value: l.descricao });
  const valorNovo = dinheiro('Valor', { required: true, value: paraBanco(centavos(l.valor)).replace('.', ',') });
  const vencimento = campo('Vencimento', { type: 'date', required: true, value: l.vencimento });
  const observacoes = campo('Observações', { maxlength: 2000, value: l.observacoes ?? '' });
  const editar = formulario('Salvar alterações', async () => {
    await dados(supabase.from('lancamentos').update({
      descricao: descricao.entrada.value.trim(),
      valor: paraBanco(centavos(valorNovo.entrada.value)),
      vencimento: vencimento.entrada.value,
      observacoes: observacoes.entrada.value.trim() || null,
      previsto: false,
    }).eq('id', id));
    recarregar();
  }, descricao.no, valorNovo.no, vencimento.no, observacoes.no);

  const serie = (cancelar) => async () => {
    await dados(supabase.rpc('alterar_serie', {
      lancamento: id, nova_descricao: descricao.entrada.value.trim(),
      novo_valor: paraBanco(centavos(valorNovo.entrada.value)), cancelar,
    }));
    recarregar();
  };

  const util = diaUtil(l.vencimento);
  const outro = campo('Anexar boleto ou outro documento', { type: 'file', accept: 'image/*,application/pdf' });
  return [
    el('h2', {}, l.descricao),
    el('p', {}, `${moeda(centavos(l.valor))}, ${SITUACOES[l.situacao]}. Vence em ${dataBr(l.vencimento)}.`
      + (util !== l.vencimento ? ` Não é dia útil: próximo em ${dataBr(util)}.` : '')),
    l.codigo_pagamento && el('p', {}, el('code', {}, l.codigo_pagamento)),
    pagar,
    baixas.length > 0 && [el('h2', {}, 'Pagamentos'), lista(baixas.map((b) => el('li', {},
      el('span', {}, `${dataBr(b.pago_em)}: ${moeda(centavos(b.valor))}`),
      el('small', {}, `Multa ${moeda(centavos(b.multa))}, juros ${moeda(centavos(b.juros))}, desconto ${moeda(centavos(b.desconto))}`),
      confirmar('Estornar', async () => {
        await dados(supabase.from('baixas').update({ excluido_em: new Date().toISOString() }).eq('id', b.id));
        recarregar();
      }))))],
    el('h2', {}, 'Anexos'),
    lista(anexos.map((a) => el('li', {}, el('span', {}, `${a.tipo}: ${a.nome}`),
      el('button', { type: 'button', onclick: () => baixarArquivo('anexos', a.caminho, a.nome) }, 'Baixar'))), 'Nenhum anexo.'),
    formulario('Enviar anexo', async () => {
      if (!outro.entrada.files[0]) throw new Error('Escolha um arquivo.');
      await anexar(outro.entrada.files[0], 'boleto');
      recarregar();
    }, outro.no),
    recolhido('Editar ou cancelar', editar,
      l.recorrencia_id && confirmar('Aplicar valor e descrição a este e aos próximos', serie(false)),
      l.recorrencia_id && confirmar('Cancelar este e os próximos', serie(true)),
      confirmar(l.cancelado ? 'Reativar' : 'Cancelar lançamento', async () => {
        await dados(supabase.from('lancamentos').update({ cancelado: !l.cancelado }).eq('id', id));
        recarregar();
      }),
      confirmar('Excluir', async () => {
        await dados(supabase.from('lancamentos').update({ excluido_em: new Date().toISOString() }).eq('id', id));
        location.hash = `#/contas/${receita ? 'receitas' : 'pagar'}`;
      })),
  ];
}

async function recorrentes(recarregar) {
  const series = await dados(supabase.from('recorrencias').select().order('descricao'));
  const descricao = campo('Descrição (ex.: internet)', { required: true, maxlength: 200 });
  const favorecido = campo('Para quem', { maxlength: 120 });
  const categoria = selecao('Categoria', await categoriasDe('despesa'), '');
  const valor = dinheiro('Valor mensal', { required: true });
  const estimado = el('input', { type: 'checkbox' });
  const primeiro = campo('Primeiro vencimento', { type: 'date', required: true, value: hoje() });
  const meses = campo('Quantos meses gerar', { type: 'number', min: 1, max: 60, value: 12, required: true });
  return [
    formulario('Gerar lançamentos', async () => {
      await dados(supabase.rpc('criar_recorrencia', {
        descricao: descricao.entrada.value.trim(),
        favorecido: favorecido.entrada.value.trim() || null,
        categoria: categoria.entrada.value || null,
        valor: paraBanco(centavos(valor.entrada.value)),
        estimado: estimado.checked,
        vencimentos: datasMensais(primeiro.entrada.value, Number(meses.entrada.value)),
      }));
      recarregar();
    }, descricao.no, valor.no, el('label', { class: 'marca' }, estimado, 'O valor é estimado'),
    primeiro.no, meses.no, categoria.no, favorecido.no),
    el('h2', {}, 'Séries cadastradas'),
    lista(series.map((s) => el('li', {}, el('span', {}, s.descricao), el('b', {}, moeda(centavos(s.valor))),
      el('small', {}, s.estimado ? 'Valor estimado' : 'Valor fixo'))), 'Nenhuma conta recorrente.'),
    el('p', {}, 'Para alterar "este e os próximos", abra um dos lançamentos em A pagar.'),
  ];
}

async function parcelas(recarregar) {
  const feitos = await dados(supabase.from('parcelamentos').select().order('descricao'));
  const descricao = campo('Descrição', { required: true, maxlength: 200 });
  const favorecido = campo('Para quem', { maxlength: 120 });
  const categoria = selecao('Categoria', await categoriasDe('despesa'), '');
  const total = dinheiro('Valor total', { required: true });
  const quantidade = campo('Número de parcelas', { type: 'number', min: 2, max: 120, value: 2, required: true });
  const primeiro = campo('Primeiro vencimento', { type: 'date', required: true, value: hoje() });
  return [
    formulario('Gerar parcelas', async () => {
      const valores = dividirParcelas(centavos(total.entrada.value), Number(quantidade.entrada.value));
      const datas = datasMensais(primeiro.entrada.value, valores.length);
      await dados(supabase.rpc('criar_parcelamento', {
        descricao: descricao.entrada.value.trim(),
        favorecido: favorecido.entrada.value.trim() || null,
        categoria: categoria.entrada.value || null,
        total: paraBanco(centavos(total.entrada.value)),
        parcelas: valores.map((v, i) => ({ valor: paraBanco(v), vencimento: datas[i] })),
      }));
      recarregar();
    }, descricao.no, total.no, quantidade.no, primeiro.no, categoria.no, favorecido.no),
    el('h2', {}, 'Parcelamentos'),
    lista(feitos.map((p) => el('li', {}, el('span', {}, p.descricao), el('b', {}, moeda(centavos(p.total))))),
      'Nenhum parcelamento.'),
  ];
}

async function carteiras(recarregar) {
  const [saldos, categorias] = await Promise.all([
    dados(supabase.rpc('saldos')),
    dados(supabase.from('categorias').select().order('tipo').order('nome')),
  ]);
  const nome = campo('Nome da conta', { required: true, maxlength: 80 });
  const tipo = selecao('Tipo', [['banco', 'Conta bancária'], ['dinheiro', 'Dinheiro']], 'banco');
  const inicial = dinheiro('Saldo inicial', { value: '0,00' });
  const opcoes = saldos.map((s) => [s.id, s.nome]);
  const origem = selecao('De', opcoes, opcoes[0]?.[0]);
  const destino = selecao('Para', opcoes, opcoes[1]?.[0]);
  const valor = dinheiro('Valor', { required: true });
  const data = campo('Data', { type: 'date', required: true, value: hoje() });
  const categoria = campo('Nome da categoria', { required: true, maxlength: 80 });
  const tipoCategoria = selecao('Para', [['despesa', 'Despesa'], ['receita', 'Receita']], 'despesa');
  const exige = el('input', { type: 'checkbox' });
  return [
    lista(saldos.map((s) => el('li', {}, el('span', {}, s.nome), el('b', {}, moeda(centavos(s.saldo))))), 'Nenhuma conta cadastrada.'),
    recolhido('Nova conta ou dinheiro', formulario('Criar', async () => {
      await dados(supabase.from('contas_financeiras').insert({
        nome: nome.entrada.value.trim(), tipo: tipo.entrada.value,
        saldo_inicial: paraBanco(centavos(inicial.entrada.value || '0')),
      }));
      recarregar();
    }, nome.no, tipo.no, inicial.no)),
    saldos.length > 1 && recolhido('Transferir entre contas', formulario('Transferir', async () => {
      await dados(supabase.from('transferencias').insert({
        origem_id: origem.entrada.value, destino_id: destino.entrada.value,
        valor: paraBanco(centavos(valor.entrada.value)), data: data.entrada.value,
      }));
      recarregar();
    }, origem.no, destino.no, valor.no, data.no)),
    el('h2', {}, 'Categorias'),
    lista(categorias.map((c) => el('li', {}, el('span', {}, c.nome),
      el('small', {}, `${c.tipo}${c.exige_comprovante ? ', exige comprovante' : ''}`))), 'Nenhuma categoria.'),
    recolhido('Nova categoria', formulario('Criar categoria', async () => {
      await dados(supabase.from('categorias').insert({
        nome: categoria.entrada.value.trim(), tipo: tipoCategoria.entrada.value, exige_comprovante: exige.checked,
      }));
      recarregar();
    }, categoria.no, tipoCategoria.no, el('label', { class: 'marca' }, exige, 'Exige comprovante para quitar'))),
  ];
}

export async function telaContas(rota, pode, recarregar) {
  const liberadas = ABAS.filter(([, , f]) => pode(f, 'ver'));
  if (!liberadas.length) return [el('h1', {}, 'Sem permissão'), el('p', {}, 'Você não tem acesso às contas.')];
  const escolhida = liberadas.find(([id]) => rota.caminho === `/contas/${id}`) ?? liberadas[0];
  const [id] = escolhida;
  const lancamento = rota.parametros.get('id');
  const telas = {
    painel,
    pagar: () => (lancamento ? detalhe(lancamento, recarregar) : listagem('despesa', rota.parametros, recarregar)),
    receitas: () => (lancamento ? detalhe(lancamento, recarregar) : listagem('receita', rota.parametros, recarregar)),
    recorrentes: () => recorrentes(recarregar),
    parcelas: () => parcelas(recarregar),
    carteiras: () => carteiras(recarregar),
    cartoes: () => extra.cartoes({ pode, recarregar }),
    orcamento: () => extra.orcamento({ pode, recarregar }),
    importar: () => extra.importar({ recarregar }),
    relatorios: () => extra.relatorios({ parametros: rota.parametros, pode }),
  };
  return [
    el('h1', {}, escolhida[1]),
    ...await telas[id](),
  ];
}
