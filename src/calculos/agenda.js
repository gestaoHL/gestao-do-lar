// Expande séries semanais em datas e aponta conflitos.
import { dias } from './frequencia.js';

const diaDaSemana = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const curto = (hora) => hora?.slice(0, 5) ?? null;

export function expandir({ inicio, fim, compromissos, excecoes, recessos }) {
  const calendario = dias(inicio, fim);
  return compromissos.flatMap((c) => calendario
    .filter((d) => (c.repete_semanal
      ? d >= c.data && (!c.ate || d <= c.ate) && diaDaSemana(d) === diaDaSemana(c.data)
      : d === c.data))
    .filter((d) => !(c.tipo === 'aula' && recessos.some((r) => r.inicio <= d && d <= r.fim)))
    .flatMap((d) => {
      const x = excecoes.find((e) => e.compromisso_id === c.id && e.data === d);
      if (x?.cancelado) return [];
      return [{ ...c, data: d, hora_inicio: curto(x?.hora_inicio ?? c.hora_inicio), hora_fim: curto(x?.hora_fim ?? c.hora_fim) }];
    }))
    .sort((a, b) => `${a.data}${a.hora_inicio ?? ''}`.localeCompare(`${b.data}${b.hora_inicio ?? ''}`));
}

const responsaveis = (e) => [e.leva, e.busca].filter(Boolean).map((n) => n.trim().toLowerCase());

export function conflitos(eventos) {
  const achados = [];
  eventos.forEach((a, i) => eventos.slice(i + 1).forEach((b) => {
    if (a.data !== b.data || !a.hora_inicio || !b.hora_inicio) return;
    if (!(a.hora_inicio < (b.hora_fim ?? b.hora_inicio) && b.hora_inicio < (a.hora_fim ?? a.hora_inicio))) return;
    if (a.filho_id === b.filho_id) achados.push({ motivo: 'filho', a, b });
    else if (responsaveis(a).some((n) => responsaveis(b).includes(n))) achados.push({ motivo: 'responsavel', a, b });
  }));
  return achados;
}
