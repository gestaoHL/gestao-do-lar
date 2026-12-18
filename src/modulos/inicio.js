// Painel inicial: cada bloco aparece só para quem tem acesso, e o banco filtra os dados.
import { dataBr, grade, hoje, indicadores, lista, painel, recolhido } from '../componentes/comuns.js';
import { campo, el, formulario } from '../componentes/dom.js';
import { expandir } from '../calculos/agenda.js';
import { alertas, TIPOS_DE_ALERTA } from '../calculos/alertas.js';
import { centavos, moeda } from '../calculos/dinheiro.js';
import { dias, horarioDoDia } from '../calculos/frequencia.js';
import { dados, supabase } from '../nucleo/supabase.js';

const tudo = (tabela, colunas = '*') => dados(supabase.from(tabela).select(colunas));

export async function telaInicio(eu, pode, recarregar) {
  const dia = hoje();
  const se = (ferramenta, consulta) => (pode(ferramenta, 'ver') ? consulta() : Promise.resolve([]));
  const semana = new Date(Date.parse(`${dia}T00:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
  const [lancamentos, compromissos, excecoes, recessos, filhos, tarefas, itens, preferencias,
    prestadores, horarios, registros, ocorrencias, atestados, fechamentos, configuracoes] = await Promise.all([
    se('contas.pagar', () => tudo('lancamentos_situacao')),
    se('filhos.agenda', () => tudo('compromissos')),
    se('filhos.agenda', () => tudo('compromisso_excecoes')),
    se('filhos.agenda', () => tudo('recessos')),
    se('filhos.agenda', () => tudo('filhos', 'id, nome')),
    se('filhos.tarefas', () => tudo('tarefas')),
    se('filhos.escola', () => tudo('itens_escolares')),
    tudo('alerta_preferencias'),
    se('prest.registro', () => tudo('prestadores')),
    se('prest.registro', () => tudo('horarios_previstos')),
    se('prest.registro', () => dados(supabase.from('registros_diarios').select().gte('data', semana))),
    se('prest.registro', () => dados(supabase.from('ocorrencias').select().is('excluido_em', null).is('convertida_em', null).gte('fim', semana))),
    se('prest.atestado', () => dados(supabase.from('ocorrencias').select('inicio, atestado_detalhe(anexo)').eq('tipo', 'atestado').is('excluido_em', null))),
    se('prest.fechamento', () => tudo('fechamentos')),
    tudo('configuracoes'),
  ]);
  const antecedencia = Object.fromEntries(preferencias.map((p) => [p.tipo, p.dias]));
  const avisos = alertas({
    hoje: dia, antecedencia, lancamentos, tarefas, itens,
    atestados: atestados.map((a) => ({ inicio: a.inicio, anexo: [a.atestado_detalhe].flat()[0]?.anexo })),
  }).map((a) => el('li', { class: a.data < dia && 'atrasada' }, el('a', { href: a.rota }, a.texto), el('small', {}, dataBr(a.data))));

  // Dias da última semana sem registro nem ocorrência.
  const ontem = new Date(Date.parse(`${dia}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  for (const p of prestadores.filter((x) => !x.fim || x.fim >= dia)) {
    const meus = horarios.filter((h) => h.prestador_id === p.id);
    const faltando = dias(semana, ontem).filter((d) => (!p.inicio || d >= p.inicio) && horarioDoDia(meus, d)
      && !registros.some((r) => r.prestador_id === p.id && r.data === d)
      && !ocorrencias.some((o) => o.prestador_id === p.id && o.inicio <= d && d <= o.fim));
    if (faltando.length) {
      avisos.push(el('li', {}, el('a', { href: `#/equipe/frequencia?p=${p.id}&mes=${faltando[0].slice(0, 7)}&dia=${faltando[0]}` },
        `${p.nome}: ${faltando.length} dia(s) sem registro`), el('small', {}, faltando.map(dataBr).join(', '))));
    }
  }
  const inicioMesPassado = new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10);
  if (pode('prest.fechamento', 'editar') && prestadores.length
    && !fechamentos.some((f) => f.inicio >= inicioMesPassado && f.situacao === 'enviado' && f.fim < dia)) {
    avisos.push(el('li', {}, el('a', { href: `#/equipe/fechamento?mes=${inicioMesPassado.slice(0, 7)}` }, 'Fechamento mensal pendente')));
  }
  const ultimoBackup = configuracoes.find((c) => c.chave === 'ultimo_backup')?.valor;
  if (eu.perfil.papel === 'administrador' && (!ultimoBackup || Date.now() - Date.parse(ultimoBackup) > 30 * 864e5)) {
    avisos.push(el('li', {}, el('a', { href: '#/adm/backup' }, 'Faça o backup do mês')));
  }

  const nomes = Object.fromEntries(filhos.map((f) => [f.id, f.nome]));
  const agendaHoje = expandir({ inicio: dia, fim: dia, compromissos, excecoes, recessos });

  const campos = Object.entries(TIPOS_DE_ALERTA).map(([tipo, [rotulo, padrao]]) =>
    [tipo, campo(`${rotulo}: avisar quantos dias antes`, { type: 'number', min: 0, max: 90, value: antecedencia[tipo] ?? padrao, required: true })]);

  const aPagar = lancamentos.filter((l) => l.tipo === 'despesa' && l.situacao !== 'paga' && l.situacao !== 'cancelada');
  const emSete = new Date(Date.parse(`${dia}T00:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);
  const resumoDe = (titulo, contas) => [titulo, moeda(contas.reduce((s, l) => s + centavos(l.valor) - centavos(l.pago), 0)),
    `${contas.length} conta(s)`, titulo === 'Contas vencidas' && contas.length > 0 && 'alerta'];

  return [
    el('h1', {}, `Olá, ${eu.perfil.nome}`),
    indicadores([
      ['Avisos pendentes', String(avisos.length), null, avisos.length > 0 && 'alerta'],
      pode('contas.pagar', 'ver') && resumoDe('Contas vencidas', aPagar.filter((l) => l.vencimento < dia)),
      pode('contas.pagar', 'ver') && resumoDe('A pagar em 7 dias', aPagar.filter((l) => l.vencimento >= dia && l.vencimento <= emSete)),
      pode('filhos.agenda', 'ver') && ['Compromissos hoje', String(agendaHoje.length)],
    ].filter(Boolean)),
    grade(
      painel('Avisos', lista(avisos, 'Nada pendente.')),
      pode('filhos.agenda', 'ver') && painel('Agenda de hoje', lista(agendaHoje.map((e) => el('li', {},
        el('span', {}, `${e.hora_inicio ?? ''} ${e.titulo}`.trim()), el('small', {}, nomes[e.filho_id] ?? ''))), 'Nada marcado hoje.')),
    ),
    recolhido('Antecedência dos avisos', formulario('Salvar', async () => {
      await dados(supabase.from('alerta_preferencias').upsert(
        campos.map(([tipo, c]) => ({ usuario_id: eu.id, tipo, dias: Number(c.entrada.value) })), { onConflict: 'usuario_id,tipo' }));
      recarregar();
    }, campos.map(([, c]) => c.no))),
  ];
}

export function telaConta(eu) {
  return [
    el('h1', {}, 'Minha conta'),
    el('p', {}, eu.perfil.nome),
    eu.temDuasEtapas
      ? el('p', {}, 'A verificação em duas etapas está ativa.')
      : el('a', { class: 'botao', href: '#/conta/duas-etapas' }, 'Ativar verificação em duas etapas'),
  ];
}
