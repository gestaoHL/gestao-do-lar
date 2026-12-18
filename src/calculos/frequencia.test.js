import { describe, expect, it } from 'vitest';
import { conflito, horasMinutos, periodo, resumo, sugerir, horarioDoDia } from './frequencia.js';

const dia = { entrada: '08:00', saida: '17:00', intervalo: 60 };
// Segunda a sexta. 2026-03-02 é uma segunda-feira.
const horarios = [{ vigente_desde: '2026-01-01', dias: { 1: dia, 2: dia, 3: dia, 4: dia, 5: dia } }];
const real = (entrada, saida, intervalo = 60) => ({ entrada, saida, intervalo });

describe('sugestões do dia (cenários 1 a 6)', () => {
  it.each([
    ['dia normal', '08:00', '17:00', 0, 0, 0],
    ['atraso', '08:12', '17:00', 12, 0, 0],
    ['hora extra', '08:00', '18:30', 0, 0, 90],
    ['atraso e extra sem compensação', '08:12', '17:30', 12, 0, 30],
    ['saída antecipada', '08:00', '16:20', 0, 40, 0],
  ])('%s', (_n, e, s, atraso, saida, extra) =>
    expect(sugerir(dia, real(e, s))).toEqual({ atraso, saidaAntecipada: saida, horaExtra: extra, classificacao: 'trabalho' }));
  it('4 horas em dia de folga são hora extra de folga', () =>
    expect(sugerir(null, real('08:00', '12:00', 0))).toEqual({ atraso: 0, saidaAntecipada: 0, horaExtra: 240, classificacao: 'folga' }));
  it('em feriado classifica como feriado', () =>
    expect(sugerir(dia, real('08:00', '12:00', 0), true).classificacao).toBe('feriado'));
});

describe('jornada que atravessa a meia-noite (cenário 9)', () => {
  const noite = { entrada: '19:00', saida: '07:00', intervalo: 0 };
  it('sem ocorrência quando cumprida', () =>
    expect(sugerir(noite, real('19:00', '07:00', 0))).toMatchObject({ atraso: 0, saidaAntecipada: 0, horaExtra: 0 }));
  it('conta no dia de início, sem falta no dia seguinte', () => {
    const r = resumo({
      inicio: '2026-03-02', fim: '2026-03-03', feriados: [], ocorrencias: [],
      horarios: [{ vigente_desde: '2026-01-01', dias: { 1: noite } }],
      registros: [{ data: '2026-03-02', ...real('19:00', '07:00', 0) }],
    });
    expect(r).toMatchObject({ previstos: 1, trabalhados: 1, semRegistro: [] });
  });
});

describe('vigência do horário (cenário 10)', () => {
  const novo = { ...dia, entrada: '09:00' };
  const h = [...horarios, { vigente_desde: '2026-03-16', dias: { 1: novo, 5: novo } }];
  it('antes da mudança vale o antigo', () => expect(horarioDoDia(h, '2026-03-13').entrada).toBe('08:00'));
  it('a partir dela vale o novo', () => expect(horarioDoDia(h, '2026-03-16').entrada).toBe('09:00'));
});

describe('atestado e falta (cenários 7 e 8)', () => {
  const atestado = { id: 'a', tipo: 'atestado', inicio: '2026-03-10', fim: '2026-03-12', dia_inteiro: true, confirmada: true };
  it('3 dias de atestado e nenhuma falta', () => {
    const r = resumo({ inicio: '2026-03-10', fim: '2026-03-12', horarios, registros: [], ocorrencias: [atestado], feriados: [] });
    expect(r).toMatchObject({ previstos: 3, diasAtestado: 3, faltasJustificadas: 0, faltasNaoJustificadas: 0, semRegistro: [] });
  });
  it('falta no mesmo dia inteiro é incompatível e oferece conversão', () => {
    const falta = { id: 'f', tipo: 'falta', inicio: '2026-03-11', fim: '2026-03-11', dia_inteiro: true };
    expect(conflito([falta], atestado)).toEqual(falta);
    expect(conflito([atestado], falta)).toEqual(atestado);
    expect(conflito([falta], { ...atestado, inicio: '2026-03-12' })).toBeNull();
  });
});

describe('resumo e período', () => {
  it('soma atrasos confirmados e lista o que falta conferir', () => {
    const r = resumo({
      inicio: '2026-03-02', fim: '2026-03-04', horarios, feriados: [],
      registros: [{ data: '2026-03-02', ...real('08:12', '17:00') }],
      ocorrencias: [
        { tipo: 'atraso', inicio: '2026-03-02', fim: '2026-03-02', minutos: 12, confirmada: true },
        { tipo: 'hora_extra', inicio: '2026-03-02', fim: '2026-03-02', minutos: 30, classificacao: 'trabalho', confirmada: false },
      ],
    });
    expect(r).toMatchObject({ atrasos: 12, extraTrabalho: 0, naoConfirmadas: 1, semRegistro: ['2026-03-03', '2026-03-04'] });
  });
  it('período civil e do dia 21 ao 20', () => {
    expect(periodo('2026-02', 1)).toEqual({ inicio: '2026-02-01', fim: '2026-02-28' });
    expect(periodo('2026-03', 21)).toEqual({ inicio: '2026-02-21', fim: '2026-03-20' });
  });
  it('mostra hh:mm', () => expect(horasMinutos(90)).toBe('01:30'));
});
