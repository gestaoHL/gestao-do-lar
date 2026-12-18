import { datasMensais } from './recorrencia.js';

const dois = (n) => String(n).padStart(2, '0');

/** Mês da fatura e vencimento de cada parcela. */
export function parcelasNoCartao({ dia_fechamento: fecha, dia_vencimento: vence }, compra, quantidade) {
  const [ano, mes, dia] = compra.split('-').map(Number);
  const primeiro = new Date(Date.UTC(ano, mes - 1 + (dia > fecha ? 1 : 0), 1)).toISOString().slice(0, 10);
  return datasMensais(primeiro, quantidade).map((fatura) => {
    const [a, m] = fatura.split('-').map(Number);
    const doVencimento = new Date(Date.UTC(a, m - 1 + (vence <= fecha ? 1 : 0), 1)).toISOString().slice(0, 8);
    return { fatura, vencimento: `${doVencimento}${dois(vence)}` };
  });
}
