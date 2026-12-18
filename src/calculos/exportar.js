// CSV com ponto e vírgula (padrão do Excel em português).
const celula = (valor) => {
  let texto = String(valor ?? '');
  // Texto que começa como fórmula é neutralizado; números negativos passam.
  if (/^[=+@\t\r]|^-(?![\d.,]+$)/.test(texto)) texto = `'${texto}`;
  return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
};
export const paraCsv = (linhas) => linhas.map((l) => l.map(celula).join(';')).join('\r\n');

export function baixarCsv(nome, linhas) {
  const url = URL.createObjectURL(new Blob(['﻿', paraCsv(linhas)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nome}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
