import { describe, expect, it } from 'vitest';
import { paraCsv } from './exportar.js';

describe('CSV', () => {
  it('usa ponto e vírgula e protege aspas e quebras', () =>
    expect(paraCsv([['a', 'b;c'], ['d "e"', 'f\ng']])).toBe('a;"b;c"\r\n"d ""e""";"f\ng"'));
  it('impede que texto vire fórmula na planilha', () =>
    expect(paraCsv([['=1+1', '@x', '-12,50']])).toBe("'=1+1;'@x;-12,50"));
});
