// Leitura de extratos OFX e CSV. Valores em centavos; saídas negativas.
import { centavos } from './dinheiro.js';

export function lerOfx(texto) {
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  const marca = (bloco, nome) => new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco)?.[1].trim() ?? '';
  const linhas = blocos.map((b) => {
    const d = marca(b, 'DTPOSTED');
    return {
      identificador: marca(b, 'FITID'),
      data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
      valor: centavos(Number(marca(b, 'TRNAMT').replace(',', '.'))),
      descricao: marca(b, 'MEMO') || marca(b, 'NAME'),
    };
  });
  if (!linhas.length || linhas.some((l) => !l.identificador)) throw new Error('Arquivo OFX sem lançamentos reconhecidos.');
  return linhas;
}

function campos(linha, separador) {
  const partes = [''];
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"' && aspas && linha[i + 1] === '"') partes[partes.length - 1] += linha[++i];
    else if (c === '"') aspas = !aspas;
    else if (c === separador && !aspas) partes.push('');
    else partes[partes.length - 1] += c;
  }
  return partes.map((p) => p.trim());
}

export function lerCsv(texto) {
  const [cabecalho, ...linhas] = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const separador = cabecalho?.includes(';') ? ';' : ',';
  const nomes = campos(cabecalho ?? '', separador).map((n) => n.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
  const coluna = (...aceitos) => nomes.findIndex((n) => aceitos.includes(n));
  const [data, valor, descricao] = [coluna('data'), coluna('valor'), coluna('descricao', 'historico', 'lancamento')];
  if (data < 0 || valor < 0 || descricao < 0) throw new Error('O CSV precisa das colunas Data, Descrição (ou Histórico) e Valor.');
  const vistos = {};
  return linhas.map((l) => {
    const c = campos(l, separador);
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c[data]);
    const dia = br ? `${br[3]}-${br[2]}-${br[1]}` : c[data];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error(`Data inválida no CSV: ${c[data]}`);
    const item = { data: dia, valor: centavos(c[valor]), descricao: c[descricao] };
    const chave = `${item.data}|${item.valor}|${item.descricao}`;
    vistos[chave] = (vistos[chave] ?? 0) + 1;
    return { identificador: `${chave}|${vistos[chave]}`, ...item };
  });
}

/** Lançamento em aberto com o mesmo valor e vencimento até 5 dias de distância. */
export function sugerirPar(item, abertos) {
  const tipo = item.valor < 0 ? 'despesa' : 'receita';
  const distancia = (l) => Math.abs(Date.parse(l.vencimento) - Date.parse(item.data)) / 864e5;
  return abertos.filter((l) => l.tipo === tipo && centavos(l.valor) - centavos(l.pago) === Math.abs(item.valor) && distancia(l) <= 5)
    .sort((a, b) => distancia(a) - distancia(b))[0] ?? null;
}
