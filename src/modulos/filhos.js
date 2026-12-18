// Filhos: agenda, perfil, escola e rotina.
import { abas, baixarArquivo, confirmar, dataBr, enviarArquivo, hoje, lista, recolhido } from '../componentes/comuns.js';
import { campo, el, formulario, selecao } from '../componentes/dom.js';
import { registros } from '../componentes/registros.js';
import { conflitos, expandir } from '../calculos/agenda.js';
import { centavos, moeda, paraBanco } from '../calculos/dinheiro.js';
import { dias } from '../calculos/frequencia.js';
import { dados, supabase } from '../nucleo/supabase.js';

const TIPOS = [['aula', 'Aula'], ['prova', 'Prova'], ['tarefa', 'Tarefa'], ['reuniao', 'Reunião'], ['evento', 'Evento'], ['atividade', 'Atividade']];
const nomeTipo = Object.fromEntries(TIPOS);
const ABAS = [['agenda', 'Agenda', 'filhos.agenda'], ['perfil', 'Perfil', 'filhos.perfil'], ['escola', 'Escola', 'filhos.escola'],
  ['tarefas', 'Tarefas', 'filhos.tarefas'], ['pedagogico', 'Pedagógico', 'filhos.pedagogico'],
  ['atividades', 'Atividades', 'filhos.atividades'], ['transporte', 'Transporte', 'filhos.transporte'],
  ['materiais', 'Materiais', 'filhos.materiais'], ['emergencia', 'Emergência', 'filhos.emergencia'], ['custos', 'Custos', 'filhos.custos']];
const CUSTOS = [['matricula', 'Matrícula'], ['mensalidade', 'Mensalidade'], ['material', 'Material'], ['atividade', 'Atividade'],
  ['transporte', 'Transporte'], ['evento', 'Evento'], ['outro', 'Outro']];

const somarDias = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

function intervaloDa(visao, base) {
  if (visao === 'dia') return { inicio: base, fim: base };
  if (visao === 'mes') {
    const [a, m] = base.split('-').map(Number);
    return { inicio: `${base.slice(0, 7)}-01`, fim: new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) };
  }
  const segunda = somarDias(base, -((new Date(`${base}T00:00:00Z`).getUTCDay() + 6) % 7));
  return { inicio: segunda, fim: somarDias(segunda, 6) };
}

async function agenda({ filhos, parametros, pode, recarregar }) {
  const visao = parametros.get('v') ?? 'semana';
  const base = parametros.get('d') ?? hoje();
  const filtro = parametros.get('t') ?? '';
  const { inicio, fim } = intervaloDa(visao, base);
  const [compromissos, excecoes, recessos] = await Promise.all([
    dados(supabase.from('compromissos').select()),
    dados(supabase.from('compromisso_excecoes').select().gte('data', inicio).lte('data', fim)),
    dados(supabase.from('recessos').select().order('inicio')),
  ]);
  const todos = expandir({ inicio, fim, compromissos, excecoes, recessos });
  const eventos = todos.filter((e) => !filtro || e.tipo === filtro);
  const filho = Object.fromEntries(filhos.map((f) => [f.id, f]));
  const ir = (mudanca) => {
    const p = new URLSearchParams({ v: visao, d: base, t: filtro, ...mudanca });
    location.hash = `#/filhos/agenda?${p}`;
  };
  const quando = campo('Data', { type: 'date', value: base });
  quando.entrada.addEventListener('change', () => ir({ d: quando.entrada.value }));
  const ver = selecao('Visão', [['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']], visao);
  ver.entrada.addEventListener('change', () => ir({ v: ver.entrada.value }));
  const tipo = selecao('Tipo', [['', 'Todos'], ...TIPOS], filtro);
  tipo.entrada.addEventListener('change', () => ir({ t: tipo.entrada.value }));

  const cartao = (e) => {
    const marca = el('span', { class: 'cor' });
    marca.style.background = filho[e.filho_id]?.cor ?? '';
    const novaEntrada = el('input', { type: 'time', value: e.hora_inicio, 'aria-label': 'Novo início nesta data' });
    const novaSaida = el('input', { type: 'time', value: e.hora_fim, 'aria-label': 'Novo fim nesta data' });
    const excecao = async (linha) => {
      await dados(supabase.from('compromisso_excecoes').upsert(
        { compromisso_id: e.id, filho_id: e.filho_id, data: e.data, ...linha }, { onConflict: 'compromisso_id,data' }));
      recarregar();
    };
    return el('li', {}, marca, el('details', {},
      el('summary', {}, el('span', {}, `${e.hora_inicio ?? ''} ${e.titulo}`.trim()),
        el('small', {}, ` ${filho[e.filho_id]?.nome ?? ''}, ${nomeTipo[e.tipo]}`
          + `${e.leva ? `, leva: ${e.leva}` : ''}${e.busca ? `, busca: ${e.busca}` : ''}${e.local ? `, ${e.local}` : ''}`)),
      e.repete_semanal && pode('filhos.agenda', 'criar') && [
        formulario('Mudar só esta data', () => excecao({ cancelado: false, hora_inicio: novaEntrada.value || null, hora_fim: novaSaida.value || null }), novaEntrada, novaSaida),
        confirmar('Cancelar só esta data', () => excecao({ cancelado: true })),
      ],
      pode('filhos.agenda', 'excluir') && confirmar(e.repete_semanal ? 'Excluir a série toda' : 'Excluir', async () => {
        await dados(supabase.from('compromissos').delete().eq('id', e.id));
        recarregar();
      })));
  };

  const opcoesFilho = filhos.map((f) => [f.id, f.nome]);
  return [
    ver.no, quando.no, tipo.no,
    conflitos(todos).map((c) => el('p', { class: 'erro' },
      `Conflito em ${dataBr(c.a.data)}: ${c.a.titulo} e ${c.b.titulo} (${c.motivo === 'filho' ? 'mesmo filho' : 'mesmo responsável'}).`)),
    dias(inicio, fim).map((d) => {
      const doDia = eventos.filter((e) => e.data === d);
      if (!doDia.length && visao !== 'dia') return null;
      return [el('h2', {}, dataBr(d)), lista(doDia.map(cartao), 'Nada marcado.')];
    }).filter(Boolean),
    eventos.length === 0 && visao !== 'dia' && el('p', {}, 'Nada marcado neste período.'),
    pode('filhos.agenda', 'criar') && registros({
      tabela: 'compromissos', linhas: [], vazio: ' ', titulo: 'Novo compromisso', recarregar,
      pode: (a) => a === 'criar', resumo: () => [''],
      campos: [['filho_id', 'Filho', 'select', { itens: opcoesFilho }], ['tipo', 'Tipo', 'select', { itens: TIPOS }],
        ['titulo', 'Título', 'text', { required: true, maxlength: 160 }], ['data', 'Data', 'date', { required: true, value: base }],
        ['hora_inicio', 'Começa', 'time'], ['hora_fim', 'Termina', 'time'], ['repete_semanal', 'Repete toda semana', 'checkbox'],
        ['ate', 'Repete até', 'date'], ['local', 'Local', 'text'], ['leva', 'Quem leva', 'text'], ['busca', 'Quem busca', 'text']],
    }).slice(1),
    el('h2', {}, 'Recessos (suspendem as aulas)'),
    registros({
      tabela: 'recessos', linhas: recessos, titulo: 'Novo recesso', recarregar,
      pode: (a) => a !== 'editar' && pode('filhos.agenda', a),
      resumo: (r) => [r.nome, `${dataBr(r.inicio)} a ${dataBr(r.fim)}`],
      campos: [['nome', 'Nome', 'text', { required: true }], ['inicio', 'De', 'date', { required: true }], ['fim', 'Até', 'date', { required: true }]],
    }),
  ];
}

async function custos({ filho, pode, recarregar }) {
  const linhas = (await dados(supabase.rpc('custos_dos_filhos'))).filter((c) => c.filho === filho.id);
  const tipo = selecao('Tipo', CUSTOS, 'mensalidade');
  const descricao = campo('Descrição', { required: true, maxlength: 160 });
  const valor = campo('Valor', { required: true, inputmode: 'decimal' });
  const vencimento = campo('Vencimento', { type: 'date', required: true, value: hoje() });
  return [
    el('p', {}, `Total lançado: ${moeda(linhas.reduce((s, c) => s + centavos(c.valor), 0))}`),
    lista(linhas.map((c) => el('li', {}, el('span', {}, c.descricao), el('b', {}, moeda(centavos(c.valor))),
      el('small', {}, `${centavos(c.pago) >= centavos(c.valor) ? 'Pago' : 'Em aberto'}, vence ${dataBr(c.vencimento)}`),
      pode('contas.pagar', 'ver') && el('a', { href: `#/contas/pagar?id=${c.lancamento}` }, 'Ver conta'))), 'Nenhum custo lançado.'),
    pode('filhos.custos', 'criar') && recolhido('Lançar custo', formulario('Lançar e gerar conta', async () => {
      await dados(supabase.rpc('lancar_custo', {
        filho: filho.id, tipo: tipo.entrada.value, descricao: descricao.entrada.value.trim(),
        valor: paraBanco(centavos(valor.entrada.value)), vencimento: vencimento.entrada.value,
      }));
      recarregar();
    }, tipo.no, descricao.no, valor.no, vencimento.no)),
  ];
}

// Cada aba simples é descrita por tabela, campos e resumo.
const SIMPLES = {
  escola: {
    tabela: 'itens_escolares', titulo: 'Novo item da escola', ordem: 'prazo',
    campos: [['tipo', 'Tipo', 'select', { itens: [['comunicado', 'Comunicado'], ['autorizacao', 'Autorização a assinar'], ['professor', 'Professor'], ['grade', 'Grade horária'], ['ano_letivo', 'Ano letivo']] }],
      ['titulo', 'Título', 'text', { required: true }], ['detalhe', 'Detalhe', 'textarea'], ['prazo', 'Prazo', 'date'], ['concluido', 'Resolvido', 'checkbox']],
    resumo: (l) => [l.titulo, `${l.tipo.replace('_', ' ')}${l.prazo ? `, até ${dataBr(l.prazo)}` : ''}${l.concluido ? ', resolvido' : ''}`],
  },
  tarefas: {
    tabela: 'tarefas', titulo: 'Nova tarefa ou prova', ordem: 'entrega',
    campos: [['tipo', 'Tipo', 'select', { itens: [['tarefa', 'Tarefa'], ['prova', 'Prova']] }], ['disciplina', 'Disciplina'],
      ['descricao', 'Descrição ou conteúdo', 'textarea', { required: true }], ['entrega', 'Data de entrega ou da prova', 'date', { required: true }],
      ['plano_estudo', 'Plano de estudo', 'textarea'], ['concluido', 'Feito', 'checkbox']],
    resumo: (l) => [`${l.disciplina ?? (l.tipo === 'prova' ? 'Prova' : 'Tarefa')}: ${l.descricao.slice(0, 60)}`, `${dataBr(l.entrega)}${l.concluido ? ', feito' : ''}`],
  },
  pedagogico: {
    tabela: 'acompanhamentos', titulo: 'Novo acompanhamento', ordem: 'periodo',
    campos: [['periodo', 'Período (ex.: 1º bimestre)', 'text', { required: true }], ['area', 'Disciplina ou área'],
      ['nota', 'Nota (deixe vazio se for parecer)'], ['parecer', 'Parecer descritivo', 'textarea']],
    resumo: (l) => [`${l.periodo}${l.area ? `, ${l.area}` : ''}`, l.nota ? `nota ${l.nota}` : 'parecer'],
  },
  atividades: {
    tabela: 'atividades', titulo: 'Nova atividade', ordem: 'modalidade',
    campos: [['modalidade', 'Modalidade', 'text', { required: true }], ['local', 'Local'], ['professor', 'Professor'],
      ['inicio', 'Começa em', 'date'], ['fim', 'Termina em', 'date'], ['material', 'Material'], ['apresentacoes', 'Apresentações e competições', 'textarea']],
    resumo: (l) => [l.modalidade, [l.local, l.professor].filter(Boolean).join(', ')],
  },
  transporte: {
    tabela: 'autorizados_buscar', titulo: 'Nova pessoa autorizada', ordem: 'nome',
    campos: [['nome', 'Nome', 'text', { required: true }], ['relacao', 'Relação com a criança'], ['contato', 'Contato']],
    resumo: (l) => [l.nome, [l.relacao, l.contato].filter(Boolean).join(', ')],
  },
  materiais: {
    tabela: 'materiais', titulo: 'Novo item', ordem: 'item',
    campos: [['ano', 'Ano letivo', 'number', { required: true, value: new Date().getFullYear() }], ['item', 'Item', 'text', { required: true }], ['comprado', 'Já comprado', 'checkbox']],
    resumo: (l) => [l.item, `${l.ano}, ${l.comprado ? 'comprado' : 'pendente'}`],
  },
  emergencia: {
    tabela: 'ficha_emergencia', titulo: 'Preencher ficha', ordem: 'filho_id', unico: true,
    campos: [['contatos', 'Contatos de emergência', 'textarea'], ['alergias', 'Alergias', 'textarea'], ['plano_saude', 'Plano de saúde'], ['observacoes', 'Observações', 'textarea']],
    resumo: () => ['Ficha de emergência', 'toque para abrir'],
  },
};

async function simples(aba, { filho, pode, recarregar }) {
  const c = SIMPLES[aba];
  const ferramenta = `filhos.${aba}`;
  const linhas = await dados(supabase.from(c.tabela).select().eq('filho_id', filho.id).order(c.ordem));
  const extra = aba !== 'tarefas' ? undefined : (l) => {
    const arquivo = el('input', { type: 'file', accept: 'image/*,application/pdf', 'aria-label': 'Anexo' });
    return [
      l.anexo && el('button', { type: 'button', onclick: () => baixarArquivo('filhos', l.anexo, 'anexo') }, 'Baixar anexo'),
      pode(ferramenta, 'criar') && formulario('Enviar anexo', async () => {
        if (!arquivo.files[0]) throw new Error('Escolha um arquivo.');
        const caminho = await enviarArquivo('filhos', filho.id, arquivo.files[0]);
        await dados(supabase.from('tarefas').update({ anexo: caminho }).eq('id', l.id));
        recarregar();
      }, arquivo),
    ];
  };
  const partes = registros({
    tabela: c.tabela, linhas, campos: c.campos, fixos: { filho_id: filho.id }, resumo: c.resumo, titulo: c.titulo,
    recarregar, pode: (a) => pode(ferramenta, a) && !(c.unico && a === 'criar' && linhas.length), extra,
  });

  if (aba === 'atividades' && linhas.length) {
    const presencas = await dados(supabase.from('presencas').select().eq('filho_id', filho.id).order('data', { ascending: false }).limit(30));
    const nome = Object.fromEntries(linhas.map((l) => [l.id, l.modalidade]));
    partes.push(el('h2', {}, 'Presenças'), registros({
      tabela: 'presencas', linhas: presencas, fixos: { filho_id: filho.id }, titulo: 'Registrar presença', recarregar,
      pode: (a) => pode(ferramenta, a),
      campos: [['atividade_id', 'Atividade', 'select', { itens: linhas.map((l) => [l.id, l.modalidade]) }],
        ['data', 'Data', 'date', { required: true, value: hoje() }], ['presente', 'Esteve presente', 'checkbox', { padrao: true }]],
      resumo: (p) => [nome[p.atividade_id] ?? '', `${dataBr(p.data)}, ${p.presente ? 'presente' : 'faltou'}`],
    }));
  }
  return partes;
}

async function perfil({ filhos, filho, pode, recarregar }) {
  const campos = [['nome', 'Nome', 'text', { required: true, maxlength: 120 }], ['nascimento', 'Nascimento', 'date'], ['escola', 'Escola'],
    ['turma', 'Turma'], ['turno', 'Turno', 'select', { itens: [['', 'Não informado'], ['manha', 'Manhã'], ['tarde', 'Tarde'], ['integral', 'Integral'], ['noite', 'Noite']] }],
    ['responsaveis', 'Responsáveis'], ['cor', 'Cor na agenda', 'color', { value: '#2f6b57' }]];
  return registros({
    tabela: 'filhos', linhas: filho ? filhos : [], campos, titulo: 'Cadastrar filho', recarregar,
    pode: (a) => a !== 'excluir' && pode('filhos.perfil', a),
    resumo: (f) => [f.nome, [f.escola, f.turma].filter(Boolean).join(', ')],
  });
}

export async function telaFilhos(rota, pode, recarregar) {
  const liberadas = ABAS.filter(([, , f]) => pode(f, 'ver'));
  if (!liberadas.length) return [el('h1', {}, 'Sem permissão'), el('p', {}, 'Você não tem acesso a esta área.')];
  const [id] = liberadas.find(([a]) => rota.caminho === `/filhos/${a}`) ?? liberadas[0];
  const filhos = await dados(supabase.from('filhos').select().order('nome'));
  const filho = filhos.find((f) => f.id === rota.parametros.get('f')) ?? filhos[0];
  const contexto = { filhos, filho, parametros: rota.parametros, pode, recarregar };

  let corpo;
  if (id === 'perfil') corpo = await perfil(contexto);
  else if (!filho) corpo = [el('p', {}, 'Nenhum filho disponível. Cadastre na aba Perfil ou peça a atribuição ao administrador.')];
  else if (id === 'agenda') corpo = await agenda(contexto);
  else {
    const quem = selecao('Filho', filhos.map((f) => [f.id, f.nome]), filho.id);
    quem.entrada.addEventListener('change', () => { location.hash = `#/filhos/${id}?f=${quem.entrada.value}`; });
    corpo = [quem.no, ...[await (id === 'custos' ? custos(contexto) : simples(id, contexto))].flat()];
  }
  return [
    el('h1', {}, 'Filhos'),
    abas(liberadas.map(([a, nome]) => [`#/filhos/${a}`, nome]), `#/filhos/${id}`),
    ...corpo,
  ];
}
