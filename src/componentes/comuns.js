// Peças usadas pelos módulos de negócio.
import { el } from './dom.js';
import { supabase, dados } from '../nucleo/supabase.js';

/** Data AAAA-MM-DD no formato brasileiro, sem conversão de fuso. */
export const dataBr = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
export const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

export const abas = (itens, atual) => el('div', { class: 'abas' },
  itens.map(([href, nome]) => el('a', { href, 'aria-current': href === atual && 'page' }, nome)));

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
