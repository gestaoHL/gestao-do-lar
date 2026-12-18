// Lista + inclusão + edição de uma tabela simples. O banco decide o que cada um pode.
import { confirmar, lista, recolhido } from './comuns.js';
import { el, formulario } from './dom.js';
import { dados, supabase } from '../nucleo/supabase.js';

function controle([chave, rotulo, tipo = 'text', opcoes = {}], valor) {
  if (tipo === 'select') {
    const entrada = el('select', {}, opcoes.itens.map(([v, t]) => el('option', { value: v, selected: v === valor }, t)));
    return { chave, no: el('label', {}, rotulo, entrada), ler: () => entrada.value || null, limpar: () => {} };
  }
  if (tipo === 'checkbox') {
    const entrada = el('input', { type: 'checkbox', checked: valor ?? opcoes.padrao });
    return { chave, no: el('label', { class: 'marca' }, entrada, rotulo), ler: () => entrada.checked, limpar: () => {} };
  }
  const longo = tipo === 'textarea';
  const entrada = el(longo ? 'textarea' : 'input', { ...(longo ? { rows: 3 } : { type: tipo }), ...opcoes });
  entrada.value = valor ?? opcoes.value ?? '';
  return {
    chave,
    no: el('label', {}, rotulo, entrada),
    ler: () => {
      const texto = entrada.value.trim();
      if (!texto) return null;
      return tipo === 'number' ? Number(texto) : texto;
    },
    limpar: () => { entrada.value = ''; },
  };
}

/**
 * campos: [chave, rótulo, tipo, atributos]. resumo(linha) devolve [título, detalhe].
 * pode(acao) vem da permissão da ferramenta.
 */
export function registros({ tabela, linhas, campos, fixos = {}, resumo, pode, recarregar, titulo, vazio, extra }) {
  const formularioDe = (linha) => {
    const controles = campos.map((c) => controle(c, linha?.[c[0]]));
    return formulario(linha ? 'Salvar' : 'Adicionar', async () => {
      const valores = { ...fixos, ...Object.fromEntries(controles.map((c) => [c.chave, c.ler()])) };
      // Campos vazios ficam de fora na inclusão, para o banco usar o padrão.
      if (!linha) Object.keys(valores).forEach((k) => valores[k] === null && delete valores[k]);
      await dados(linha ? supabase.from(tabela).update(valores).eq('id', linha.id) : supabase.from(tabela).insert(valores));
      recarregar();
    }, controles.map((c) => c.no));
  };
  return [
    lista(linhas.map((l) => {
      const [nome, detalhe] = resumo(l);
      return el('li', {},
        el('details', {}, el('summary', {}, el('span', {}, nome), detalhe && el('small', {}, ` ${detalhe}`)),
          extra?.(l),
          pode('editar') && formularioDe(l),
          pode('excluir') && confirmar('Excluir', async () => {
            await dados(supabase.from(tabela).delete().eq('id', l.id));
            recarregar();
          })));
    }), vazio ?? 'Nada cadastrado.'),
    pode('criar') && recolhido(titulo, formularioDe(null)),
  ];
}
