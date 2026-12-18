// Cartões, orçamento, importação de extrato e relatórios.
import { confirmar, dataBr, hoje, lista, recolhido } from '../componentes/comuns.js';
import { campo, el, formulario, selecao } from '../componentes/dom.js';
import { botoesDeExportacao } from '../componentes/planilha.js';
import { parcelasNoCartao } from '../calculos/cartao.js';
import { centavos, moeda, paraBanco } from '../calculos/dinheiro.js';
import { lerCsv, lerOfx, sugerirPar } from '../calculos/extrato.js';
import { dividirParcelas } from '../calculos/parcelas.js';
import { dados, supabase } from '../nucleo/supabase.js';

const total = (linhas, f = (l) => centavos(l.valor)) => linhas.reduce((s, l) => s + f(l), 0);
const mesBr = (iso) => iso.slice(0, 7).split('-').reverse().join('/');

export async function cartoes({ pode, recarregar }) {
  const [lidos, carteiras, categorias, compras] = await Promise.all([
    dados(supabase.from('cartoes').select().eq('ativo', true).order('nome')),
    dados(supabase.from('contas_financeiras').select().eq('ativa', true).order('nome')),
    dados(supabase.from('categorias').select().eq('tipo', 'despesa').order('nome')),
    dados(supabase.from('lancamentos_situacao').select().not('cartao_id', 'is', null).order('fatura').order('data_compra')),
  ]);
  const nome = campo('Nome do cartão', { required: true, maxlength: 80 });
  const final4 = campo('4 últimos dígitos (nunca o número todo)', { required: true, pattern: '[0-9]{4}', maxlength: 4, inputmode: 'numeric' });
  const fecha = campo('Dia do fechamento (1 a 28)', { type: 'number', min: 1, max: 28, required: true });
  const vence = campo('Dia do vencimento (1 a 28)', { type: 'number', min: 1, max: 28, required: true });
  const novoCartao = pode('contas.cartoes', 'criar') && recolhido('Novo cartão', formulario('Cadastrar cartão', async () => {
    await dados(supabase.from('cartoes').insert({
      nome: nome.entrada.value.trim(), final4: final4.entrada.value,
      dia_fechamento: Number(fecha.entrada.value), dia_vencimento: Number(vence.entrada.value),
    }));
    recarregar();
  }, nome.no, final4.no, fecha.no, vence.no));
  if (!lidos.length) return [el('p', {}, 'Nenhum cartão cadastrado.'), novoCartao];

  const qual = selecao('Cartão', lidos.map((c) => [c.id, `${c.nome} (final ${c.final4})`]), lidos[0].id);
  const descricao = campo('Descrição', { required: true, maxlength: 190 });
  const valor = campo('Valor total', { required: true, inputmode: 'decimal' });
  const quantidade = campo('Parcelas', { type: 'number', min: 1, max: 48, value: 1, required: true });
  const data = campo('Data da compra', { type: 'date', required: true, value: hoje() });
  const categoria = selecao('Categoria', [['', 'Sem categoria'], ...categorias.map((c) => [c.id, c.nome])], '');

  const faturas = [...new Set(compras.map((c) => `${c.cartao_id}|${c.fatura}`))].map((chave) => {
    const [cartao, mes] = chave.split('|');
    const itens = compras.filter((c) => c.cartao_id === cartao && c.fatura === mes && c.situacao !== 'cancelada');
    const falta = total(itens, (l) => centavos(l.valor) - centavos(l.pago));
    const origem = selecao('Pagar com', carteiras.map((c) => [c.id, c.nome]), carteiras[0]?.id);
    const quando = campo('Pago em', { type: 'date', required: true, value: hoje() });
    return el('li', {}, el('details', {},
      el('summary', {}, el('span', {}, `${lidos.find((c) => c.id === cartao)?.nome ?? 'Cartão'}, fatura ${mesBr(mes)}: ${moeda(total(itens))}`),
        el('small', {}, falta ? `Falta ${moeda(falta)}, vence ${dataBr(itens[0]?.vencimento)}` : 'Paga')),
      lista(itens.map((i) => el('li', {}, el('a', { href: `#/contas/pagar?id=${i.id}` }, i.descricao),
        el('b', {}, moeda(centavos(i.valor))), el('small', {}, `Compra em ${dataBr(i.data_compra)}`)))),
      falta > 0 && pode('contas.cartoes', 'editar') && carteiras.length > 0 && formulario('Pagar fatura', async () => {
        await dados(supabase.rpc('pagar_fatura', { cartao, mes, conta: origem.entrada.value, pago_em: quando.entrada.value }));
        recarregar();
      }, origem.no, quando.no)));
  });

  return [
    pode('contas.cartoes', 'criar') && recolhido('Nova compra', formulario('Lançar compra', async () => {
      const cartao = lidos.find((c) => c.id === qual.entrada.value);
      const valores = dividirParcelas(centavos(valor.entrada.value), Number(quantidade.entrada.value));
      const datas = parcelasNoCartao(cartao, data.entrada.value, valores.length);
      await dados(supabase.rpc('criar_compra', {
        cartao: cartao.id, descricao: descricao.entrada.value.trim(), categoria: categoria.entrada.value || null,
        data_compra: data.entrada.value, parcelas: valores.map((v, i) => ({ valor: paraBanco(v), ...datas[i] })),
      }));
      recarregar();
    }, qual.no, descricao.no, valor.no, quantidade.no, data.no, categoria.no)),
    el('h2', {}, 'Faturas'),
    lista(faturas, 'Nenhuma compra.'),
    novoCartao,
  ];
}

export async function comparacaoDeOrcamento(mes) {
  const [limites, categorias, despesas] = await Promise.all([
    dados(supabase.from('orcamentos').select()),
    dados(supabase.from('categorias').select('id, nome')),
    dados(supabase.from('lancamentos_situacao').select('categoria_id, valor, situacao').eq('tipo', 'despesa').eq('competencia', `${mes}-01`)),
  ]);
  return limites.map((o) => {
    const gasto = total(despesas.filter((d) => d.categoria_id === o.categoria_id && d.situacao !== 'cancelada'));
    const limite = centavos(o.limite);
    const porcento = Math.floor((gasto * 100) / limite);
    const barra = el('progress', { max: 100, value: Math.min(porcento, 100), 'aria-label': `${porcento}% do limite` });
    return el('li', { class: porcento >= 100 && 'atrasada' },
      el('span', {}, categorias.find((c) => c.id === o.categoria_id)?.nome ?? ''),
      el('b', {}, `${moeda(gasto)} de ${moeda(limite)}`), barra,
      el('small', {}, porcento >= 100 ? `Limite atingido (${porcento}%)` : porcento >= 80 ? `Atenção: ${porcento}% do limite` : `${porcento}% do limite`));
  });
}

export async function orcamento({ pode, recarregar }) {
  const categorias = await dados(supabase.from('categorias').select().eq('tipo', 'despesa').order('nome'));
  const categoria = selecao('Categoria', categorias.map((c) => [c.id, c.nome]), categorias[0]?.id);
  const limite = campo('Limite mensal', { required: true, inputmode: 'decimal' });
  return [
    lista(await comparacaoDeOrcamento(hoje().slice(0, 7)), 'Nenhum limite definido.'),
    !categorias.length && el('p', {}, 'Crie categorias de despesa em Cadastros, Contas e categorias.'),
    categorias.length > 0 && pode('contas.orcamento', 'criar') && recolhido('Definir limite', formulario('Salvar limite', async () => {
      await dados(supabase.from('orcamentos').upsert(
        { categoria_id: categoria.entrada.value, limite: paraBanco(centavos(limite.entrada.value)) }, { onConflict: 'categoria_id' }));
      recarregar();
    }, categoria.no, limite.no)),
  ];
}

export async function importar({ recarregar }) {
  const [carteiras, abertos] = await Promise.all([
    dados(supabase.from('contas_financeiras').select().eq('ativa', true).order('nome')),
    dados(supabase.from('lancamentos_situacao').select().neq('situacao', 'paga').neq('situacao', 'cancelada').eq('restrito', false)),
  ]);
  if (!carteiras.length) return [el('p', {}, 'Cadastre uma conta em Cadastros, Contas e categorias, antes de importar.')];
  const conta = selecao('Conta do extrato', carteiras.map((c) => [c.id, c.nome]), carteiras[0].id);
  const arquivo = campo('Arquivo OFX ou CSV', { type: 'file', accept: '.ofx,.csv', required: true });
  const previa = el('div', { class: 'link' });

  return [
    formulario('Ver prévia', async () => {
      const f = arquivo.entrada.files[0];
      if (f.size > 2 * 1024 * 1024) throw new Error('O arquivo passa de 2 MB. Exporte um período menor.');
      const bytes = await f.arrayBuffer();
      let texto = new TextDecoder('utf-8').decode(bytes);
      // Muitos bancos exportam em Windows-1252.
      if (texto.includes('�')) texto = new TextDecoder('windows-1252').decode(bytes);
      const linhas = f.name.toLowerCase().endsWith('.ofx') ? lerOfx(texto) : lerCsv(texto);
      const ja = new Set((await dados(supabase.from('extrato_itens').select('identificador').eq('conta_id', conta.entrada.value))).map((i) => i.identificador));
      const usados = new Set();
      const escolhas = linhas.map((item) => {
        const par = sugerirPar(item, abertos.filter((a) => !usados.has(a.id)));
        if (par) usados.add(par.id);
        const repetido = ja.has(item.identificador);
        const acao = el('select', { 'aria-label': `O que fazer com ${item.descricao}`, disabled: repetido },
          repetido ? el('option', { value: '' }, 'Já importado') : [
            par && el('option', { value: par.id }, `Dar baixa em "${par.descricao}"`),
            el('option', { value: 'novo' }, 'Criar lançamento novo'),
            el('option', { value: '' }, 'Ignorar'),
          ]);
        return { item, acao, no: el('li', {}, el('span', {}, `${dataBr(item.data)} ${item.descricao}`), el('b', {}, moeda(item.valor)), acao) };
      });
      previa.replaceChildren(el('h2', {}, `${linhas.length} lançamentos no arquivo`), lista(escolhas.map((e) => e.no)),
        formulario('Importar os marcados', async () => {
          for (const { item, acao } of escolhas.filter((e) => e.acao.value)) {
            await dados(supabase.rpc('importar_item', {
              conta: conta.entrada.value, identificador: item.identificador, data: item.data, valor: paraBanco(item.valor),
              descricao: item.descricao.slice(0, 200), lancamento: acao.value === 'novo' ? null : acao.value,
            }));
            acao.value = '';
          }
          recarregar();
        }));
    }, conta.no, arquivo.no),
    previa,
  ];
}

export async function relatorios({ parametros, pode }) {
  const ano = parametros.get('ano') ?? hoje().slice(0, 4);
  const por = parametros.get('por') ?? 'categoria';
  const regime = parametros.get('regime') ?? 'competencia';
  const [lancamentos, baixas, categorias] = await Promise.all([
    dados(supabase.from('lancamentos_situacao').select()),
    dados(supabase.from('baixas').select().is('excluido_em', null)),
    dados(supabase.from('categorias').select('id, nome')),
  ]);
  const nomeCategoria = Object.fromEntries(categorias.map((c) => [c.id, c.nome]));
  const porId = Object.fromEntries(lancamentos.map((l) => [l.id, l]));
  // Competência: a que mês pertence. Caixa: quando o dinheiro saiu ou entrou.
  const movimentos = regime === 'competencia'
    ? lancamentos.filter((l) => l.situacao !== 'cancelada').map((l) => ({ l, mes: l.competencia.slice(0, 7), c: centavos(l.valor) }))
    : baixas.filter((b) => porId[b.lancamento_id]).map((b) => ({
      l: porId[b.lancamento_id], mes: b.pago_em.slice(0, 7),
      c: centavos(b.valor) + centavos(b.multa) + centavos(b.juros) - centavos(b.desconto),
    }));
  const doAno = movimentos.filter((m) => m.mes.startsWith(ano));
  const chave = {
    categoria: (l) => nomeCategoria[l.categoria_id] ?? 'Sem categoria',
    favorecido: (l) => l.favorecido ?? 'Sem favorecido',
    responsavel: (l) => l.responsavel ?? 'Sem responsável',
  }[por];
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`);
  const soma = (tipo, mes) => total(doAno.filter((m) => m.l.tipo === tipo && m.mes === mes), (m) => m.c);
  const despesas = {};
  doAno.filter((m) => m.l.tipo === 'despesa').forEach((m) => {
    despesas[chave(m.l)] ??= {};
    despesas[chave(m.l)][m.mes] = (despesas[chave(m.l)][m.mes] ?? 0) + m.c;
  });
  const linhasDespesa = Object.entries(despesas)
    .map(([nome, v]) => ({ nome, v, total: Object.values(v).reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);
  const planilha = [
    ['Item', ...meses.map(mesBr), 'Total'],
    ...linhasDespesa.map((l) => [l.nome, ...meses.map((m) => (l.v[m] ?? 0) / 100), l.total / 100]),
    ['Receitas', ...meses.map((m) => soma('receita', m) / 100), total(doAno.filter((m) => m.l.tipo === 'receita'), (m) => m.c) / 100],
    ['Despesas', ...meses.map((m) => soma('despesa', m) / 100), total(doAno.filter((m) => m.l.tipo === 'despesa'), (m) => m.c) / 100],
  ];

  const ir = (mudanca) => { location.hash = `#/contas/relatorios?${new URLSearchParams({ ano, por, regime, ...mudanca })}`; };
  const anoCampo = campo('Ano', { type: 'number', min: 2000, max: 2100, value: ano });
  anoCampo.entrada.addEventListener('change', () => ir({ ano: anoCampo.entrada.value }));
  const porCampo = selecao('Agrupar despesas por', [['categoria', 'Categoria'], ['favorecido', 'Favorecido'], ['responsavel', 'Responsável']], por);
  porCampo.entrada.addEventListener('change', () => ir({ por: porCampo.entrada.value }));
  const regimeCampo = selecao('Regime', [['competencia', 'Competência'], ['caixa', 'Caixa (quando foi pago)']], regime);
  regimeCampo.entrada.addEventListener('change', () => ir({ regime: regimeCampo.entrada.value }));

  return [
    anoCampo.no, regimeCampo.no, porCampo.no,
    el('h2', {}, 'Despesas'),
    lista(linhasDespesa.map((l) => el('li', {}, el('span', {}, l.nome), el('b', {}, moeda(l.total)))), 'Sem despesas no ano.'),
    el('h2', {}, 'Fluxo mês a mês'),
    lista(meses.filter((m) => soma('receita', m) || soma('despesa', m)).map((m) => el('li', {}, el('span', {}, mesBr(m)),
      el('b', {}, moeda(soma('receita', m) - soma('despesa', m))),
      el('small', {}, `Entrou ${moeda(soma('receita', m))}, saiu ${moeda(soma('despesa', m))}`))), 'Sem movimento.'),
    pode('contas.relatorios', 'ver') && botoesDeExportacao(`relatorio-${ano}-${por}-${regime}`, planilha),
  ];
}

export function cancelarCartao(id, recarregar) {
  return confirmar('Desativar cartão', async () => {
    await dados(supabase.from('cartoes').update({ ativo: false }).eq('id', id));
    recarregar();
  });
}
