// Frequência: só tempos, em minutos inteiros. Sem tolerância, arredondamento, compensação ou dinheiro.

const emMinutos = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const horasMinutos = (m) => `${String(Math.trunc(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const data = (iso) => new Date(`${iso}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
export function dias(inicio, fim) {
  const lista = [];
  for (const d = data(inicio); iso(d) <= fim; d.setUTCDate(d.getUTCDate() + 1)) lista.push(iso(d));
  return lista;
}

/** Horário previsto do dia conforme a vigência; null em folga. */
export function horarioDoDia(horarios, dia) {
  const vigente = horarios.filter((h) => h.vigente_desde <= dia)
    .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
  return vigente?.dias[data(dia).getUTCDay()] ?? null;
}

// Fim menor ou igual ao início significa que passou da meia-noite.
function intervaloDe({ entrada, saida }) {
  const inicio = emMinutos(entrada);
  const fim = emMinutos(saida);
  return [inicio, fim <= inicio ? fim + 1440 : fim];
}

export function sugerir(previsto, realizado, feriado = false) {
  const [entrou, saiu] = intervaloDe(realizado);
  if (!previsto || feriado) {
    return {
      atraso: 0, saidaAntecipada: 0, horaExtra: Math.max(0, saiu - entrou - (realizado.intervalo ?? 0)),
      classificacao: feriado ? 'feriado' : 'folga',
    };
  }
  const [entrada, saida] = intervaloDe(previsto);
  return {
    atraso: Math.max(0, entrou - entrada),
    saidaAntecipada: Math.max(0, saida - saiu),
    horaExtra: Math.max(0, entrada - entrou) + Math.max(0, saiu - saida),
    classificacao: 'trabalho',
  };
}

const AUSENCIAS = ['falta', 'atestado', 'ferias', 'licenca'];
const ausenciaInteira = (o) => AUSENCIAS.includes(o.tipo) && o.dia_inteiro !== false;

/** Ocorrência que ocupa o mesmo dia inteiro, ou null. */
export function conflito(existentes, nova) {
  if (!ausenciaInteira(nova)) return null;
  return existentes.find((o) => o.id !== nova.id && ausenciaInteira(o) && o.inicio <= nova.fim && nova.inicio <= o.fim) ?? null;
}

export function resumo({ inicio, fim, horarios, registros, ocorrencias, feriados }) {
  const r = {
    previstos: 0, trabalhados: 0, faltasJustificadas: 0, faltasNaoJustificadas: 0, minutosFalta: 0,
    diasAtestado: 0, minutosAtestado: 0, atrasos: 0, saidasAntecipadas: 0,
    extraTrabalho: 0, extraFolga: 0, extraFeriado: 0, diasFerias: 0, diasLicenca: 0, naoConfirmadas: 0, semRegistro: [],
  };
  const registrado = new Set(registros.map((x) => x.data));
  for (const dia of dias(inicio, fim)) {
    const doDia = ocorrencias.filter((o) => o.inicio <= dia && dia <= o.fim);
    const feriado = feriados.includes(dia) || doDia.some((o) => o.tipo === 'feriado');
    const previsto = !feriado && horarioDoDia(horarios, dia);
    if (registrado.has(dia)) r.trabalhados += 1;
    if (!previsto) continue;
    r.previstos += 1;
    const inteira = doDia.find(ausenciaInteira);
    if (inteira?.tipo === 'atestado') r.diasAtestado += 1;
    if (inteira?.tipo === 'ferias') r.diasFerias += 1;
    if (inteira?.tipo === 'licenca') r.diasLicenca += 1;
    if (inteira?.tipo === 'falta') r[inteira.justificada ? 'faltasJustificadas' : 'faltasNaoJustificadas'] += 1;
    if (!registrado.has(dia) && !inteira && !doDia.some((o) => o.tipo === 'folga')) r.semRegistro.push(dia);
  }
  const soma = { atraso: 'atrasos', saida_antecipada: 'saidasAntecipadas' };
  for (const o of ocorrencias.filter((o) => o.inicio <= fim && o.fim >= inicio)) {
    if (!o.confirmada) {
      r.naoConfirmadas += 1;
      continue;
    }
    if (soma[o.tipo]) r[soma[o.tipo]] += o.minutos;
    if (o.tipo === 'hora_extra') {
      r[{ trabalho: 'extraTrabalho', folga: 'extraFolga', feriado: 'extraFeriado' }[o.classificacao]] += o.minutos;
    }
    if (o.tipo === 'falta' && !o.dia_inteiro) r.minutosFalta += o.minutos;
    if (o.tipo === 'atestado' && !o.dia_inteiro) r.minutosAtestado += o.minutos;
  }
  return r;
}

/** Mês civil (diaInicio 1) ou do dia N do mês anterior ao dia N-1 do mês. */
export function periodo(mes, diaInicio) {
  const [ano, m] = mes.split('-').map(Number);
  if (diaInicio === 1) return { inicio: `${mes}-01`, fim: iso(new Date(Date.UTC(ano, m, 0))) };
  return { inicio: iso(new Date(Date.UTC(ano, m - 2, diaInicio))), fim: iso(new Date(Date.UTC(ano, m - 1, diaInicio - 1))) };
}
