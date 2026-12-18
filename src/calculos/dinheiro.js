// Dinheiro sempre em centavos inteiros.

/** Aceita o número do banco (ponto decimal) ou o texto digitado em português. */
export function centavos(valor) {
  const texto = typeof valor === 'number' ? valor.toFixed(2).replace('.', ',')
    : String(valor).replace(/R\$|\s/g, '').replace(/^(-?\d+)\.(\d{2})$/, '$1,$2');
  const partes = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(texto);
  if (!partes) throw new Error(`Valor inválido: use o formato 1.234,56.`);
  const [, sinal, inteiro, fracao = ''] = partes;
  return (sinal ? -1 : 1) * (Number(inteiro.replaceAll('.', '')) * 100 + Number(fracao.padEnd(2, '0')));
}

export function paraBanco(c) {
  const absoluto = Math.abs(c);
  return `${c < 0 ? '-' : ''}${Math.trunc(absoluto / 100)}.${String(absoluto % 100).padStart(2, '0')}`;
}

const formato = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const moeda = (c) => formato.format(c / 100);
