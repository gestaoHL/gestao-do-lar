import { describe, expect, it } from 'vitest';
import { parcelasNoCartao } from './cartao.js';
import { lerCsv, lerOfx, sugerirPar } from './extrato.js';
import { alertas } from './alertas.js';

describe('fatura do cartão', () => {
  const cartao = { dia_fechamento: 25, dia_vencimento: 5 };
  it('até o fechamento entra na fatura do mês; o vencimento é no mês seguinte', () =>
    expect(parcelasNoCartao(cartao, '2026-03-25', 2)).toEqual([
      { fatura: '2026-03-01', vencimento: '2026-04-05' }, { fatura: '2026-04-01', vencimento: '2026-05-05' }]));
  it('depois do fechamento vai para a fatura seguinte', () =>
    expect(parcelasNoCartao(cartao, '2026-12-26', 1)).toEqual([{ fatura: '2027-01-01', vencimento: '2027-02-05' }]));
  it('vencimento depois do fechamento fica no mesmo mês', () =>
    expect(parcelasNoCartao({ dia_fechamento: 3, dia_vencimento: 10 }, '2026-03-02', 1))
      .toEqual([{ fatura: '2026-03-01', vencimento: '2026-03-10' }]));
});

describe('extrato', () => {
  it('lê OFX', () => {
    const ofx = '<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260310120000[-3:BRT]<TRNAMT>-119.90<FITID>abc1<MEMO>INTERNET FICTICIA</STMTTRN></OFX>';
    expect(lerOfx(ofx)).toEqual([{ identificador: 'abc1', data: '2026-03-10', valor: -11990, descricao: 'INTERNET FICTICIA' }]);
  });
  it('lê CSV brasileiro e gera identificador estável, inclusive para linhas repetidas', () => {
    const r = lerCsv('Data;Histórico;Valor\n10/03/2026;Padaria;-10,00\n10/03/2026;Padaria;-10,00\n11/03/2026;"Salário; fictício";1.500,00\n');
    expect(r.map((x) => x.valor)).toEqual([-1000, -1000, 150000]);
    expect(r[2].descricao).toBe('Salário; fictício');
    expect(new Set(r.map((x) => x.identificador)).size).toBe(3);
  });
  it('recusa CSV sem as colunas', () => expect(() => lerCsv('a;b\n1;2')).toThrow());
  it('sugere o lançamento de mesmo valor e data próxima', () => {
    const abertos = [
      { id: '1', tipo: 'despesa', valor: 119.9, pago: 0, vencimento: '2026-03-30' },
      { id: '2', tipo: 'despesa', valor: 119.9, pago: 0, vencimento: '2026-03-12' },
      { id: '3', tipo: 'receita', valor: 119.9, pago: 0, vencimento: '2026-03-10' },
    ];
    expect(sugerirPar({ valor: -11990, data: '2026-03-10' }, abertos).id).toBe('2');
    expect(sugerirPar({ valor: -500, data: '2026-03-10' }, abertos)).toBeNull();
  });
});

describe('alertas', () => {
  const base = { hoje: '2026-03-10', antecedencia: {}, lancamentos: [], tarefas: [], itens: [], atestados: [] };
  it('avisa conta vencida e a vencer dentro da antecedência', () => {
    const conta = (vencimento) => ({ descricao: 'X', tipo: 'despesa', situacao: 'aberta', vencimento });
    const r = alertas({ ...base, lancamentos: [conta('2026-03-01'), conta('2026-03-12'), conta('2026-03-30')] });
    expect(r.map((a) => a.data)).toEqual(['2026-03-01', '2026-03-12']);
  });
  it('respeita a antecedência do usuário', () => {
    const tarefas = [{ descricao: 'Prova', entrega: '2026-03-20', concluido: false }];
    expect(alertas({ ...base, tarefas })).toEqual([]);
    expect(alertas({ ...base, tarefas, antecedencia: { tarefas: 15 } })).toHaveLength(1);
  });
  it('avisa atestado sem anexo', () =>
    expect(alertas({ ...base, atestados: [{ inicio: '2026-03-02', anexo: null }] })).toHaveLength(1));
});
