export function dividirParcelas(total, quantidade) {
  const base = Math.trunc(total / quantidade);
  return Array.from({ length: quantidade }, (_, i) => (i === quantidade - 1 ? total - base * i : base));
}
