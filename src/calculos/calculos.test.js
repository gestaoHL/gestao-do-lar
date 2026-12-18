import { describe, expect, it } from 'vitest';
import { centavos, moeda, paraBanco } from './dinheiro.js';
import { dividirParcelas } from './parcelas.js';
import { datasMensais, diaUtil } from './recorrencia.js';

describe('dinheiro em centavos inteiros', () => {
  it.each([['1.234,56', 123456], ['1234,5', 123450], ['R$ 0,07', 7], ['10', 1000], ['-5,00', -500]])(
    'lê %s', (texto, esperado) => expect(centavos(texto)).toBe(esperado));
  it.each(['', 'abc', '1,234', '1.23,00'])('recusa "%s"', (texto) => expect(() => centavos(texto)).toThrow());
  it('converte o que vem do banco sem ponto flutuante', () => {
    expect(centavos(555.69)).toBe(55569);
    expect(centavos('331.69') + centavos('224.00')).toBe(55569);
  });
  it('grava como decimal de duas casas', () => {
    expect(paraBanco(7)).toBe('0.07');
    expect(paraBanco(-150)).toBe('-1.50');
  });
  it('mostra no formato brasileiro', () => expect(moeda(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56'));
});

describe('parcelas', () => {
  it('ajusta a diferença de centavos na última', () => expect(dividirParcelas(10000, 3)).toEqual([3333, 3333, 3334]));
  it('soma exatamente o total', () =>
    expect(dividirParcelas(99999, 7).reduce((a, b) => a + b)).toBe(99999));
});

describe('datas', () => {
  it('mantém o dia e usa o último dia nos meses curtos', () =>
    expect(datasMensais('2026-01-31', 3)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']));
  it('atravessa o ano', () => expect(datasMensais('2026-11-10', 3)).toEqual(['2026-11-10', '2026-12-10', '2027-01-10']));
  it('sinaliza o dia útil seguinte sem mudar a data', () => {
    expect(diaUtil('2026-01-03')).toBe('2026-01-05');
    expect(diaUtil('2026-01-05')).toBe('2026-01-05');
    expect(diaUtil('2026-01-01', ['2026-01-01'])).toBe('2026-01-02');
  });
});
