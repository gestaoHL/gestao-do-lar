// Datas no formato AAAA-MM-DD, calculadas em UTC para não sofrer com fuso.
const iso = (d) => d.toISOString().slice(0, 10);
const data = (texto) => new Date(`${texto}T00:00:00Z`);

export function datasMensais(primeira, quantidade) {
  const [ano, mes, dia] = primeira.split('-').map(Number);
  return Array.from({ length: quantidade }, (_, i) => {
    const ultimo = new Date(Date.UTC(ano, mes + i, 0)).getUTCDate();
    return iso(new Date(Date.UTC(ano, mes - 1 + i, Math.min(dia, ultimo))));
  });
}

/** Próximo dia útil (o próprio, se já for). */
export function diaUtil(texto, feriados = []) {
  const d = data(texto);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6 || feriados.includes(iso(d))) d.setUTCDate(d.getUTCDate() + 1);
  return iso(d);
}
