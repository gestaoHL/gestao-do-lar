import { describe, expect, it } from 'vitest';
import { conflitos, expandir } from './agenda.js';

const aula = { id: 'a', filho_id: '1', tipo: 'aula', titulo: 'Aula', data: '2026-03-02', repete_semanal: true, ate: '2026-03-30', hora_inicio: '08:00:00', hora_fim: '12:00:00' };
const em = (lista, excecoes = [], recessos = []) => expandir({ inicio: '2026-03-01', fim: '2026-03-31', compromissos: lista, excecoes, recessos });

describe('agenda', () => {
  it('repete toda semana até o fim da série', () =>
    expect(em([aula]).map((e) => e.data)).toEqual(['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30']));
  it('cancela ou muda uma única data sem alterar a série', () => {
    const r = em([aula], [
      { compromisso_id: 'a', data: '2026-03-09', cancelado: true },
      { compromisso_id: 'a', data: '2026-03-16', cancelado: false, hora_inicio: '09:00:00', hora_fim: '12:00:00' },
    ]);
    expect(r.map((e) => e.data)).not.toContain('2026-03-09');
    expect(r.find((e) => e.data === '2026-03-16').hora_inicio).toBe('09:00');
    expect(r.find((e) => e.data === '2026-03-23').hora_inicio).toBe('08:00');
  });
  it('recesso suspende aulas, mas não outros compromissos', () => {
    const medico = { ...aula, id: 'b', tipo: 'evento', repete_semanal: false, data: '2026-03-10' };
    const r = em([aula, medico], [], [{ inicio: '2026-03-09', fim: '2026-03-13' }]);
    expect(r.map((e) => e.data)).toEqual(['2026-03-02', '2026-03-10', '2026-03-16', '2026-03-23', '2026-03-30']);
  });
  it('avisa conflito do mesmo filho e do mesmo responsável', () => {
    const base = { data: '2026-03-02', repete_semanal: false, tipo: 'atividade' };
    const r = em([
      { ...base, id: 'x', filho_id: '1', titulo: 'Natação', hora_inicio: '15:00', hora_fim: '16:00', leva: 'Pessoa C' },
      { ...base, id: 'y', filho_id: '1', titulo: 'Inglês', hora_inicio: '15:30', hora_fim: '16:30' },
      { ...base, id: 'z', filho_id: '2', titulo: 'Judô', hora_inicio: '15:00', hora_fim: '16:00', leva: 'pessoa c' },
    ]);
    expect(conflitos(r).map((c) => `${c.motivo}:${c.a.id}${c.b.id}`).sort()).toEqual(['filho:xy', 'responsavel:xz']);
  });
  it('horários encostados não conflitam', () => {
    const base = { filho_id: '1', data: '2026-03-02', repete_semanal: false, tipo: 'evento' };
    expect(conflitos(em([
      { ...base, id: 'x', hora_inicio: '08:00', hora_fim: '09:00' }, { ...base, id: 'y', hora_inicio: '09:00', hora_fim: '10:00' },
    ]))).toEqual([]);
  });
});
