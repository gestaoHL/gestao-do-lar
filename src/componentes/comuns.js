// Peças usadas pelos módulos de negócio.
import { el } from './dom.js';
import { supabase, dados } from '../nucleo/supabase.js';

/** Data AAAA-MM-DD no formato brasileiro, sem conversão de fuso. */
export const dataBr = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
export const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/** Caixa com título, para dispor o conteúdo lado a lado em telas largas. */
export const painel = (titulo, ...filhos) => el('section', { class: 'painel' }, el('h2', {}, titulo), ...filhos);
export const grade = (...filhos) => el('div', { class: 'grade' }, ...filhos);

/** Faixa de números do topo: [rótulo, valor, complemento, tom]. */
export const indicadores = (itens) => el('dl', { class: 'indicadores' },
  itens.map(([rotulo, valor, complemento, tom]) => el('div', { class: tom },
    el('dt', {}, rotulo), el('dd', {}, valor), complemento && el('dd', { class: 'complemento' }, complemento))));

export const lista = (itens, vazio) => (itens.length
  ? el('ul', { class: 'lista' }, itens)
  : el('p', {}, vazio));

export const recolhido = (titulo, ...filhos) => el('details', { class: 'recolhido' }, el('summary', {}, titulo), ...filhos);

/** Botão que pede um segundo toque antes de executar. */
export function confirmar(rotulo, acao) {
  let armado = false;
  const erro = el('p', { class: 'erro', role: 'alert' });
  const botao = el('button', {
    type: 'button',
    onclick: async () => {
      if (!armado) {
        armado = true;
        botao.textContent = `Confirmar: ${rotulo.toLowerCase()}?`;
        return;
      }
      botao.disabled = true;
      try {
        await acao();
      } catch (e) {
        erro.textContent = e.message;
        botao.disabled = false;
      }
    },
  }, rotulo);
  return el('div', {}, botao, erro);
}

export const TIPOS_DE_ARQUIVO = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Envia ao bucket privado e devolve o caminho. */
export async function enviarArquivo(bucket, dono, arquivo) {
  const extensao = TIPOS_DE_ARQUIVO[arquivo.type];
  if (!extensao) throw new Error('Envie um arquivo PDF, JPG, PNG ou WEBP.');
  if (arquivo.size > 10 * 1024 * 1024) throw new Error('O arquivo passa de 10 MB.');
  const caminho = `${dono}/${crypto.randomUUID()}.${extensao}`;
  await dados(supabase.storage.from(bucket).upload(caminho, arquivo, { contentType: arquivo.type }));
  return caminho;
}

/** Baixa com a sessão autenticada, sem gerar link público. */
export async function baixarArquivo(bucket, caminho, nome) {
  const blob = await dados(supabase.storage.from(bucket).download(caminho));
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
