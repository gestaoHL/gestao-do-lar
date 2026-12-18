// Exportação em CSV, XLSX e PDF (impressão do navegador).
import { el } from './dom.js';
import { baixarCsv } from '../calculos/exportar.js';

export async function xlsx(abas) {
  const { default: escrever } = await import('write-excel-file/universal-single-thread');
  return escrever(abas.map(({ nome, linhas }) => ({
    sheet: nome.slice(0, 31),
    // Célula vazia é null; o restante vira texto ou número.
    data: linhas.map((l) => l.map((v) => (v === null || v === undefined || v === '' ? null
      : typeof v === 'number' ? v : String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 32000)))),
  })));
}

export function salvar(blob, nome) {
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const botoesDeExportacao = (nome, linhas) => [
  el('button', { type: 'button', onclick: async () => salvar(await (await xlsx([{ nome: 'Dados', linhas }])).toBlob(), `${nome}.xlsx`) }, 'Baixar XLSX'),
  el('button', { type: 'button', onclick: () => baixarCsv(nome, linhas) }, 'Baixar CSV'),
  el('button', { type: 'button', onclick: () => print() }, 'Imprimir ou salvar em PDF'),
];
