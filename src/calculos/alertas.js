export const TIPOS_DE_ALERTA = { contas: ['Contas a vencer', 7], tarefas: ['Provas e entregas', 7], autorizacoes: ['Autorizações e comunicados', 10] };

const somar = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Cada lista já chega filtrada pelas permissões do banco. */
export function alertas({ hoje, antecedencia, lancamentos, tarefas, itens, atestados }) {
  const limite = (tipo) => somar(hoje, antecedencia[tipo] ?? TIPOS_DE_ALERTA[tipo][1]);
  return [
    ...lancamentos.filter((l) => l.tipo === 'despesa' && !['paga', 'cancelada'].includes(l.situacao) && l.vencimento <= limite('contas'))
      .map((l) => ({ data: l.vencimento, texto: `${l.vencimento < hoje ? 'Conta vencida' : 'Conta a vencer'}: ${l.descricao}`, rota: `#/contas/pagar?id=${l.id}` })),
    ...tarefas.filter((t) => !t.concluido && t.entrega >= hoje && t.entrega <= limite('tarefas'))
      .map((t) => ({ data: t.entrega, texto: `Entrega ou prova: ${t.disciplina ?? t.descricao}`, rota: '#/filhos/tarefas' })),
    ...itens.filter((i) => !i.concluido && i.prazo && i.prazo <= limite('autorizacoes'))
      .map((i) => ({ data: i.prazo, texto: `Prazo da escola: ${i.titulo}`, rota: '#/filhos/escola' })),
    ...atestados.filter((a) => !a.anexo)
      .map((a) => ({ data: a.inicio, texto: 'Atestado sem anexo', rota: '#/equipe/frequencia' })),
  ].sort((a, b) => a.data.localeCompare(b.data));
}
