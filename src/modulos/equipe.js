// Prestadores de serviço: frequência, cadastro, fechamento e registro de pagamentos.
import { abas, baixarArquivo, confirmar, dataBr, enviarArquivo, hoje, lista, recolhido } from '../componentes/comuns.js';
import { campo, el, formulario, selecao } from '../componentes/dom.js';
import { botoesDeExportacao } from '../componentes/planilha.js';
import { centavos, moeda, paraBanco } from '../calculos/dinheiro.js';
import { baixarCsv } from '../calculos/exportar.js';
import { dias, horarioDoDia, horasMinutos, periodo, resumo, sugerir } from '../calculos/frequencia.js';
import { dados, supabase } from '../nucleo/supabase.js';

const TIPOS = [['falta', 'Falta'], ['atestado', 'Atestado'], ['atraso', 'Atraso'], ['saida_antecipada', 'Saída antecipada'],
  ['hora_extra', 'Hora extra'], ['ferias', 'Férias'], ['licenca', 'Licença'], ['folga', 'Folga'], ['feriado', 'Feriado']];
const nomeTipo = Object.fromEntries(TIPOS);
const ABAS = [['frequencia', 'Frequência', 'prest.registro'], ['cadastro', 'Cadastro', 'prest.cadastro'],
  ['fechamento', 'Fechamento', 'prest.fechamento'], ['pagamentos', 'Pagamentos', 'prest.pagamentos'],
  ['relatorios', 'Relatórios', 'prest.relatorios']];
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const POR_MINUTOS = ['atraso', 'saida_antecipada', 'hora_extra'];

const hhmm = (hora) => hora?.slice(0, 5);
const comHoras = (registro) => ({ ...registro, entrada: hhmm(registro.entrada), saida: hhmm(registro.saida) });
const feriadosDe = async () => (await dados(supabase.from('feriados').select('data'))).map((f) => f.data);
const diaInicio = async () => {
  const [c] = await dados(supabase.from('configuracoes').select().eq('chave', 'fechamento_dia_inicio'));
  return Number(c?.valor ?? 1);
};

const descreverOcorrencia = (o) => `${nomeTipo[o.tipo]}${o.minutos ? ` ${horasMinutos(o.minutos)}` : ''}`
  + (o.tipo === 'falta' ? (o.justificada ? ' justificada' : ' não justificada') : '')
  + (o.tipo === 'hora_extra' ? ` (${o.classificacao})` : '') + (o.confirmada ? '' : ', a confirmar');

function escolha(prestadores, id, mes, rota) {
  const pessoa = selecao('Pessoa', prestadores.map((p) => [p.id, p.nome]), id);
  const quando = campo('Mês', { type: 'month', value: mes });
  const ir = () => { location.hash = `#/equipe/${rota}?p=${pessoa.entrada.value}&mes=${quando.entrada.value}`; };
  pessoa.entrada.addEventListener('change', ir);
  quando.entrada.addEventListener('change', ir);
  return [pessoa.no, quando.no];
}

async function painelDoDia({ prestador, dia, previsto, feriado, registro, ocorrencias, pode, recarregar }) {
  const entrada = campo('Entrada', { type: 'time', required: true, value: hhmm(registro?.entrada) ?? previsto?.entrada });
  const saida = campo('Saída', { type: 'time', required: true, value: hhmm(registro?.saida) ?? previsto?.saida });
  const intervalo = campo('Intervalo (minutos)', { type: 'number', min: 0, max: 720, required: true, value: registro?.intervalo ?? previsto?.intervalo ?? 0 });

  const gravar = async (valores) => {
    await dados(supabase.from('registros_diarios').upsert(
      { prestador_id: prestador, data: dia, ...valores }, { onConflict: 'prestador_id,data' }));
    recarregar();
  };

  const sugestoes = registro ? sugerir(feriado ? null : previsto, comHoras(registro), feriado) : null;
  const pendentes = sugestoes ? [
    ['atraso', sugestoes.atraso], ['saida_antecipada', sugestoes.saidaAntecipada], ['hora_extra', sugestoes.horaExtra],
  ].filter(([tipo, m]) => m > 0 && !ocorrencias.some((o) => o.tipo === tipo)) : [];

  const tipo = selecao('Tipo', TIPOS, 'falta');
  const fim = campo('Até', { type: 'date', required: true, value: dia, min: dia });
  const minutos = campo('Minutos (atraso, saída antecipada, hora extra ou parte do dia)', { type: 'number', min: 1 });
  const justificada = el('input', { type: 'checkbox' });
  const autorizou = campo('Quem autorizou (hora extra)', { maxlength: 120 });
  const observacao = campo('Observação', { maxlength: 500 });

  const inserir = (linha) => dados(supabase.from('ocorrencias').insert({
    prestador_id: prestador, inicio: dia, confirmada: pode('prest.ocorrencias', 'aprovar'), ...linha,
  }));

  return el('section', { class: 'dia-aberto' },
    el('h2', {}, `${dataBr(dia)}${feriado ? ', feriado' : previsto ? `, previsto ${previsto.entrada} às ${previsto.saida}` : ', folga'}`),
    previsto && !registro && !feriado && formulario('Dia normal', () => gravar({
      entrada: previsto.entrada, saida: previsto.saida, intervalo: previsto.intervalo,
    })),
    recolhido(registro ? 'Corrigir horários' : 'Lançar horários diferentes',
      formulario('Salvar horários', () => gravar({
        entrada: entrada.entrada.value, saida: saida.entrada.value, intervalo: Number(intervalo.entrada.value),
      }), entrada.no, saida.no, intervalo.no)),
    registro && el('p', {}, `Realizado: ${hhmm(registro.entrada)} às ${hhmm(registro.saida)}, intervalo ${horasMinutos(registro.intervalo)}.`),
    pendentes.map(([t, m]) => formulario(`Registrar ${nomeTipo[t].toLowerCase()} de ${horasMinutos(m)}`, async () => {
      await inserir({ tipo: t, fim: dia, minutos: m, classificacao: t === 'hora_extra' ? sugestoes.classificacao : null });
      recarregar();
    })),
    lista(ocorrencias.map((o) => el('li', {},
      el('span', {}, descreverOcorrencia(o)),
      o.observacao && el('small', {}, o.observacao),
      !o.confirmada && pode('prest.ocorrencias', 'aprovar') && confirmar('Confirmar', async () => {
        await dados(supabase.from('ocorrencias').update({ confirmada: true }).eq('id', o.id));
        recarregar();
      }),
      o.tipo === 'falta' && confirmar('Converter em atestado', async () => {
        await dados(supabase.rpc('converter_em_atestado', { falta: o.id }));
        recarregar();
      }),
      o.tipo === 'atestado' && pode('prest.atestado', 'ver') && el('a', { href: `#/equipe/frequencia?atestado=${o.id}` }, 'Motivo e anexo'),
      confirmar('Excluir', async () => {
        await dados(supabase.from('ocorrencias').update({ excluido_em: new Date().toISOString() }).eq('id', o.id));
        recarregar();
      }))), 'Nenhuma ocorrência neste dia.'),
    pode('prest.ocorrencias', 'criar') && recolhido('Nova ocorrência', formulario('Registrar ocorrência', async () => {
      const t = tipo.entrada.value;
      const m = Number(minutos.entrada.value) || null;
      if (POR_MINUTOS.includes(t) && !m) throw new Error('Informe os minutos.');
      await inserir({
        tipo: t,
        fim: POR_MINUTOS.includes(t) ? dia : fim.entrada.value,
        dia_inteiro: !m,
        minutos: m,
        justificada: t === 'falta' ? justificada.checked : null,
        classificacao: t === 'hora_extra' ? (feriado ? 'feriado' : previsto ? 'trabalho' : 'folga') : null,
        autorizado_por: autorizou.entrada.value.trim() || null,
        observacao: observacao.entrada.value.trim() || null,
      });
      recarregar();
    }, tipo.no, fim.no, minutos.no, el('label', { class: 'marca' }, justificada, 'Falta justificada'), autorizou.no, observacao.no)));
}

async function atestado(id, pode, recarregar) {
  const [d] = await dados(supabase.from('atestado_detalhe').select().eq('ocorrencia_id', id));
  const motivo = campo('Motivo (não registre diagnóstico nem CID)', { maxlength: 500, value: d?.motivo ?? '' });
  const entregue = campo('Entregue em', { type: 'date', value: d?.entregue_em ?? hoje() });
  const arquivo = campo('Anexo (foto ou PDF)', { type: 'file', accept: 'image/*,application/pdf' });
  const podeGravar = pode('prest.atestado', d ? 'editar' : 'criar');
  return [
    el('h2', {}, 'Atestado'),
    el('a', { href: '#/equipe/frequencia' }, 'Voltar para a frequência'),
    d?.anexo && el('button', { type: 'button', onclick: () => baixarArquivo('atestados', d.anexo, 'atestado') }, 'Baixar anexo'),
    podeGravar && formulario('Salvar', async () => {
      const file = arquivo.entrada.files[0];
      const anexo = file ? await enviarArquivo('atestados', id, file) : d?.anexo ?? null;
      const linha = { ocorrencia_id: id, motivo: motivo.entrada.value.trim() || null, entregue_em: entregue.entrada.value || null, anexo };
      await dados(d ? supabase.from('atestado_detalhe').update(linha).eq('ocorrencia_id', id)
        : supabase.from('atestado_detalhe').insert(linha));
      recarregar();
    }, motivo.no, entregue.no, arquivo.no),
  ];
}

async function frequencia(parametros, pode, recarregar) {
  if (parametros.get('atestado')) return atestado(parametros.get('atestado'), pode, recarregar);
  const prestadores = await dados(supabase.from('prestadores').select().order('nome'));
  if (!prestadores.length) return [el('p', {}, 'Cadastre a primeira pessoa na aba Cadastro.')];
  const id = parametros.get('p') ?? prestadores[0].id;
  const mes = parametros.get('mes') ?? hoje().slice(0, 7);
  const { inicio, fim } = periodo(mes, 1);
  const [horarios, registros, ocorrencias, feriados] = await Promise.all([
    dados(supabase.from('horarios_previstos').select().eq('prestador_id', id)),
    dados(supabase.from('registros_diarios').select().eq('prestador_id', id).gte('data', inicio).lte('data', fim)),
    dados(supabase.from('ocorrencias').select().eq('prestador_id', id).is('excluido_em', null).is('convertida_em', null)
      .lte('inicio', fim).gte('fim', inicio)),
    feriadosDe(),
  ]);
  const aberto = parametros.get('dia') ?? (hoje().startsWith(mes) ? hoje() : inicio);
  const doDia = (dia) => ocorrencias.filter((o) => o.inicio <= dia && dia <= o.fim);
  const eFeriado = (dia) => feriados.includes(dia) || doDia(dia).some((o) => o.tipo === 'feriado');

  const calendario = el('div', { class: 'calendario' },
    SEMANA.map((s) => el('span', { class: 'semana' }, s.slice(0, 3))),
    Array.from({ length: new Date(`${inicio}T00:00:00Z`).getUTCDay() }, () => el('span', {})),
    dias(inicio, fim).map((dia) => {
      const marcas = doDia(dia);
      const registrado = registros.some((r) => r.data === dia);
      const rotulo = marcas[0] ? nomeTipo[marcas[0].tipo] : registrado ? 'ok' : '';
      return el('a', {
        href: `#/equipe/frequencia?p=${id}&mes=${mes}&dia=${dia}`,
        class: marcas[0] ? `marcado ${marcas[0].tipo}` : registrado ? 'marcado ok' : '',
        'aria-current': dia === aberto && 'date',
        'aria-label': `${dataBr(dia)} ${rotulo}`,
      }, el('b', {}, String(Number(dia.slice(8)))), el('small', {}, rotulo));
    }));

  return [
    escolha(prestadores, id, mes, 'frequencia'),
    calendario,
    await painelDoDia({
      prestador: id, dia: aberto, previsto: horarioDoDia(horarios, aberto), feriado: eFeriado(aberto),
      registro: registros.find((r) => r.data === aberto), ocorrencias: doDia(aberto), pode, recarregar,
    }),
  ];
}

async function ficha(id, pode, recarregar) {
  const [p] = id ? await dados(supabase.from('prestadores').select().eq('id', id)) : [null];
  const perfis = pode('adm.usuarios', 'ver')
    ? await dados(supabase.from('perfis').select('id, nome').eq('papel', 'prestador')) : [];
  const nome = campo('Nome', { required: true, maxlength: 120, value: p?.nome ?? '' });
  const funcao = campo('Função', { maxlength: 80, value: p?.funcao ?? '' });
  const contratacao = selecao('Contratação', [['mensalista', 'Mensalista'], ['diarista', 'Diarista'], ['autonomo', 'Autônomo'], ['empresa', 'Empresa']], p?.contratacao ?? 'mensalista');
  const inicio = campo('Início', { type: 'date', value: p?.inicio ?? '' });
  const fim = campo('Fim', { type: 'date', value: p?.fim ?? '' });
  const contato = campo('Contato', { maxlength: 200, value: p?.contato ?? '' });
  const usuario = selecao('Usuário desta pessoa na plataforma', [['', 'Nenhum'], ...perfis.map((u) => [u.id, u.nome])], p?.usuario_id ?? '');

  const dadosGerais = formulario('Salvar cadastro', async () => {
    const linha = {
      nome: nome.entrada.value.trim(), funcao: funcao.entrada.value.trim() || null, contratacao: contratacao.entrada.value,
      inicio: inicio.entrada.value || null, fim: fim.entrada.value || null, contato: contato.entrada.value.trim() || null,
      ...(perfis.length ? { usuario_id: usuario.entrada.value || null } : {}),
    };
    if (p) await dados(supabase.from('prestadores').update(linha).eq('id', p.id));
    else await dados(supabase.from('prestadores').insert(linha));
    recarregar();
  }, nome.no, funcao.no, contratacao.no, inicio.no, fim.no, contato.no, perfis.length > 0 && usuario.no);
  if (!p) return [dadosGerais];

  const partes = [dadosGerais];
  if (pode('prest.cadastro', 'editar')) {
    const [s] = await dados(supabase.from('prestador_sensivel').select().eq('prestador_id', p.id));
    const campos = [['cpf', 'CPF', 20], ['pix', 'Chave Pix', 140], ['banco', 'Dados bancários', 200]]
      .map(([chave, rotulo, max]) => [chave, campo(rotulo, { type: 'password', autocomplete: 'off', maxlength: max, value: s?.[chave] ?? '' })]);
    partes.push(recolhido('Dados sensíveis',
      el('button', { type: 'button', onclick: () => campos.forEach(([, c]) => { c.entrada.type = c.entrada.type === 'password' ? 'text' : 'password'; }) }, 'Mostrar ou ocultar'),
      formulario('Salvar dados sensíveis', async () => {
        const linha = { prestador_id: p.id, ...Object.fromEntries(campos.map(([k, c]) => [k, c.entrada.value.trim() || null])) };
        await dados(s ? supabase.from('prestador_sensivel').update(linha).eq('prestador_id', p.id)
          : supabase.from('prestador_sensivel').insert(linha));
        recarregar();
      }, campos.map(([, c]) => c.no))));
  }
  if (pode('prest.horario', 'ver')) {
    const horarios = await dados(supabase.from('horarios_previstos').select().eq('prestador_id', p.id).order('vigente_desde', { ascending: false }));
    const desde = campo('Vale a partir de', { type: 'date', required: true, value: hoje() });
    const linhas = SEMANA.map((dia, n) => {
      const atual = horarios[0]?.dias[n];
      const e = el('input', { type: 'time', value: atual?.entrada, 'aria-label': `${dia}: entrada` });
      const s = el('input', { type: 'time', value: atual?.saida, 'aria-label': `${dia}: saída` });
      const i = el('input', { type: 'number', min: 0, max: 720, value: atual?.intervalo ?? 60, 'aria-label': `${dia}: intervalo em minutos` });
      return { n, e, s, i, no: el('fieldset', { class: 'horario' }, el('legend', {}, dia), e, s, i) };
    });
    partes.push(el('h2', {}, 'Horário previsto'),
      lista(horarios.map((h) => el('li', {}, el('span', {}, `Desde ${dataBr(h.vigente_desde)}`),
        el('small', {}, Object.entries(h.dias).map(([n, d]) => `${SEMANA[n].slice(0, 3)} ${d.entrada}–${d.saida}`).join(', ')))), 'Sem horário cadastrado.'),
      recolhido('Novo horário (meses anteriores não mudam)', formulario('Salvar horário', async () => {
        const escolhidos = Object.fromEntries(linhas.filter((l) => l.e.value && l.s.value)
          .map((l) => [l.n, { entrada: l.e.value, saida: l.s.value, intervalo: Number(l.i.value) }]));
        await dados(supabase.from('horarios_previstos').upsert(
          { prestador_id: p.id, vigente_desde: desde.entrada.value, dias: escolhidos }, { onConflict: 'prestador_id,vigente_desde' }));
        recarregar();
      }, desde.no, el('p', {}, 'Entrada, saída e intervalo em minutos. Deixe em branco os dias de folga.'), linhas.map((l) => l.no))));
  }
  return partes;
}

async function cadastro(parametros, pode, recarregar) {
  const id = parametros.get('id');
  if (id) return [el('a', { href: '#/equipe/cadastro' }, 'Voltar'), ...await ficha(id, pode, recarregar)];
  const prestadores = await dados(supabase.from('prestadores').select().order('nome'));
  return [
    lista(prestadores.map((p) => el('li', {}, el('a', { href: `#/equipe/cadastro?id=${p.id}` }, p.nome),
      el('small', {}, [p.funcao, p.contratacao].filter(Boolean).join(', ')))), 'Ninguém cadastrado.'),
    pode('prest.cadastro', 'criar') && recolhido('Cadastrar pessoa', ...await ficha(null, pode, recarregar)),
  ];
}

const COLUNAS = [['previstos', 'Dias previstos'], ['trabalhados', 'Dias trabalhados'], ['faltasJustificadas', 'Faltas justificadas'],
  ['faltasNaoJustificadas', 'Faltas não justificadas'], ['minutosFalta', 'Horas de falta', true], ['diasAtestado', 'Dias de atestado'],
  ['minutosAtestado', 'Horas de atestado', true], ['atrasos', 'Atrasos', true], ['saidasAntecipadas', 'Saídas antecipadas', true],
  ['extraTrabalho', 'Extra em dia de trabalho', true], ['extraFolga', 'Extra em folga', true], ['extraFeriado', 'Extra em feriado', true],
  ['diasFerias', 'Dias de férias'], ['diasLicenca', 'Dias de licença']];

async function fechamento(parametros, pode, recarregar) {
  const mes = parametros.get('mes') ?? hoje().slice(0, 7);
  const { inicio, fim } = periodo(mes, await diaInicio());
  const [prestadores, horarios, registros, ocorrencias, feriados, fechados] = await Promise.all([
    dados(supabase.from('prestadores').select().order('nome')),
    dados(supabase.from('horarios_previstos').select()),
    dados(supabase.from('registros_diarios').select().gte('data', inicio).lte('data', fim)),
    dados(supabase.from('ocorrencias').select().is('excluido_em', null).is('convertida_em', null)
      .lte('inicio', fim).gte('fim', inicio).order('inicio')),
    feriadosDe(),
    dados(supabase.from('fechamentos').select().eq('inicio', inicio).eq('fim', fim)),
  ]);
  const atual = fechados[0] ?? { situacao: 'aberto', versao: 0 };
  const versoes = atual.id && pode('prest.fechamento', 'editar')
    ? await dados(supabase.from('fechamento_versoes').select().eq('fechamento_id', atual.id).order('versao')) : [];
  const ativos = prestadores.filter((p) => (!p.inicio || p.inicio <= fim) && (!p.fim || p.fim >= inicio));
  const resumos = ativos.map((p) => {
    const meus = (x) => x.prestador_id === p.id;
    const eventos = ocorrencias.filter(meus);
    return {
      id: p.id,
      nome: p.nome,
      totais: resumo({ inicio, fim: fim < hoje() ? fim : hoje(), horarios: horarios.filter(meus), registros: registros.filter(meus), ocorrencias: eventos, feriados }),
      detalhes: eventos.map((o) => `${dataBr(o.inicio)}${o.fim !== o.inicio ? ` a ${dataBr(o.fim)}` : ''}: ${descreverOcorrencia(o)}`),
    };
  });
  const valor = (totais, [chave, , emHoras]) => (emHoras ? horasMinutos(totais[chave]) : String(totais[chave]));

  const anterior = versoes.length > 1 ? versoes.at(-2).resumo : null;
  const ultima = versoes.at(-1)?.resumo;
  const mudancas = anterior ? ultima.flatMap((r) => {
    const antes = anterior.find((a) => a.id === r.id);
    return COLUNAS.filter((c) => antes?.totais[c[0]] !== r.totais[c[0]])
      .map((c) => `${r.nome}, ${c[1]}: ${antes ? valor(antes.totais, c) : '—'} → ${valor(r.totais, c)}`);
  }) : [];

  const mudar = (situacao, motivo = null) => async () => {
    await dados(supabase.rpc('salvar_fechamento', { de: inicio, ate: fim, nova_situacao: situacao, resumo: resumos, motivo }));
    recarregar();
  };
  const motivo = campo('Motivo da reabertura', { maxlength: 300, required: true });
  const quando = campo('Mês', { type: 'month', value: mes });
  quando.entrada.addEventListener('change', () => { location.hash = `#/equipe/fechamento?mes=${quando.entrada.value}`; });
  const pendencias = resumos.flatMap((r) => [
    ...(r.totais.semRegistro.length ? [`${r.nome}: sem registro em ${r.totais.semRegistro.map(dataBr).join(', ')}`] : []),
    ...(r.totais.naoConfirmadas ? [`${r.nome}: ${r.totais.naoConfirmadas} ocorrência(s) a confirmar`] : []),
  ]);
  const planilha = () => baixarCsv(`frequencia-${inicio}-a-${fim}`, [
    ['Pessoa', ...COLUNAS.map((c) => c[1])],
    ...resumos.map((r) => [r.nome, ...COLUNAS.map((c) => valor(r.totais, c))]),
    [], ['Pessoa', 'Ocorrência'],
    ...resumos.flatMap((r) => r.detalhes.map((d) => [r.nome, d])),
  ]);

  return [
    quando.no,
    el('p', {}, `Período de ${dataBr(inicio)} a ${dataBr(fim)}. Situação: ${{ aberto: 'aberto', conferido: 'conferido', enviado: 'enviado à folha' }[atual.situacao]}${atual.versao ? `, versão ${atual.versao}` : ''}.`),
    atual.situacao !== 'enviado' && pendencias.length > 0 && [el('h2', {}, 'Antes de conferir'), lista(pendencias.map((t) => el('li', {}, t)))],
    resumos.map((r) => el('section', { class: 'folha' }, el('h2', {}, r.nome),
      lista(COLUNAS.map((c) => el('li', {}, el('span', {}, c[1]), el('b', {}, valor(r.totais, c))))),
      r.detalhes.length > 0 && lista(r.detalhes.map((d) => el('li', {}, d))),
      el('p', { class: 'assinatura' }, 'Assinatura: ______________________________'))),
    mudancas.length > 0 && [el('h2', {}, 'O que mudou na última versão'), lista(mudancas.map((m) => el('li', {}, m)))],
    el('button', { type: 'button', onclick: planilha }, 'Baixar planilha (CSV)'),
    el('button', { type: 'button', onclick: () => print() }, 'Imprimir ou salvar em PDF'),
    pode('prest.fechamento', 'editar') && atual.situacao === 'aberto' && confirmar('Marcar como conferido', mudar('conferido')),
    pode('prest.fechamento', 'editar') && atual.situacao === 'conferido' && confirmar('Enviar à folha e bloquear', mudar('enviado')),
    pode('prest.fechamento', 'aprovar') && atual.situacao !== 'aberto' && recolhido('Reabrir',
      formulario('Reabrir período', () => mudar('aberto', motivo.entrada.value)(), motivo.no)),
  ];
}

async function pagamentos(parametros, pode, recarregar) {
  const mes = parametros.get('mes') ?? hoje().slice(0, 7);
  const editando = parametros.get('id');
  const [prestadores, tipos, todos, situacoes] = await Promise.all([
    dados(supabase.from('prestadores').select().order('nome')),
    dados(supabase.from('tipos_gasto').select().eq('ativo', true).order('nome')),
    dados(supabase.from('pagamentos').select('*, pagamento_itens(*)')),
    dados(supabase.rpc('situacao_pagamentos')),
  ]);
  const doMes = todos.filter((p) => p.referencia.startsWith(mes));
  const atual = todos.find((p) => p.id === editando);
  const situacao = (p) => situacoes.find((s) => s.pagamento === p.id);
  const nomeDe = (id) => prestadores.find((x) => x.id === id)?.nome ?? '';

  const quando = campo('Mês de referência', { type: 'month', value: mes });
  quando.entrada.addEventListener('change', () => { location.hash = `#/equipe/pagamentos?mes=${quando.entrada.value}`; });

  const pessoa = selecao('Pessoa', prestadores.map((p) => [p.id, p.nome]), atual?.prestador_id ?? prestadores[0]?.id);
  const referencia = campo('Referência', { type: 'month', required: true, value: atual?.referencia.slice(0, 7) ?? mes });
  const vencimento = campo('Vencimento', { type: 'date', required: true, value: situacao(atual ?? {})?.vencimento ?? hoje() });
  const diaria = el('input', { type: 'checkbox', checked: atual?.diaria, disabled: Boolean(atual) });
  const servico = campo('Serviço (diárias e avulsos)', { maxlength: 200, value: atual?.servico ?? '' });
  const valores = tipos.map((t) => {
    const item = atual?.pagamento_itens.find((i) => i.tipo_gasto_id === t.id);
    return [t, campo(t.nome, { inputmode: 'decimal', autocomplete: 'off', value: item ? paraBanco(centavos(item.valor)).replace('.', ',') : '' })];
  });
  const total = campo('Valor pago (total)', { inputmode: 'decimal', required: true, value: atual ? paraBanco(centavos(atual.total)).replace('.', ',') : '' });
  const soma = el('p', { role: 'status' });
  const somar = () => {
    try {
      soma.textContent = `Soma da distribuição: ${moeda(valores.reduce((s, [, c]) => s + centavos(c.entrada.value || '0'), 0))}`;
    } catch (e) {
      soma.textContent = e.message;
    }
  };
  valores.forEach(([, c]) => c.entrada.addEventListener('input', somar));
  somar();

  const copiar = async () => {
    const [ano, m] = mes.split('-').map(Number);
    const anterior = new Date(Date.UTC(ano, m - 2, 1)).toISOString().slice(0, 7);
    const ultimo = todos.filter((p) => p.prestador_id === pessoa.entrada.value && p.referencia.startsWith(anterior)).at(-1);
    if (!ultimo) {
      soma.textContent = 'Não há pagamento desta pessoa no mês anterior.';
      return;
    }
    total.entrada.value = paraBanco(centavos(ultimo.total)).replace('.', ',');
    valores.forEach(([t, c]) => {
      const item = ultimo.pagamento_itens.find((i) => i.tipo_gasto_id === t.id);
      c.entrada.value = item ? paraBanco(centavos(item.valor)).replace('.', ',') : '';
    });
    somar();
  };

  const form = formulario(atual ? 'Salvar alterações' : 'Registrar pagamento', async () => {
    const itens = valores.map(([t, c]) => ({ tipo: t.id, c: centavos(c.entrada.value || '0') }))
      .filter((i) => i.c > 0).map((i) => ({ tipo: i.tipo, valor: paraBanco(i.c) }));
    await dados(supabase.rpc('salvar_pagamento', {
      pagamento: atual?.id ?? null, prestador: pessoa.entrada.value, referencia: `${referencia.entrada.value}-01`,
      vencimento: vencimento.entrada.value, total: paraBanco(centavos(total.entrada.value)), itens,
      diaria: diaria.checked, servico: servico.entrada.value.trim() || null,
    }));
    location.hash = `#/equipe/pagamentos?mes=${referencia.entrada.value}`;
    recarregar();
  }, pessoa.no, referencia.no, vencimento.no, el('label', { class: 'marca' }, diaria, 'É diária ou serviço avulso'), servico.no,
  !atual && el('button', { type: 'button', onclick: copiar }, 'Copiar do mês anterior'),
  valores.map(([, c]) => c.no), total.no, soma);

  const porTipo = tipos.map((t) => [t.nome, doMes.flatMap((p) => p.pagamento_itens)
    .filter((i) => i.tipo_gasto_id === t.id).reduce((s, i) => s + centavos(i.valor), 0)]).filter(([, v]) => v > 0);

  return [
    quando.no,
    lista(doMes.map((p) => {
      const s = situacao(p);
      const quitado = s && centavos(s.pago) >= centavos(p.total);
      return el('li', {},
        el('a', { href: `#/equipe/pagamentos?mes=${mes}&id=${p.id}` }, `${nomeDe(p.prestador_id)}${p.diaria ? `: ${p.servico ?? 'diária'}` : ''}`),
        el('b', {}, moeda(centavos(p.total))),
        el('small', {}, quitado ? 'Pago' : `Em aberto, vence ${dataBr(s?.vencimento)}`),
        pode('contas.pagar', 'ver') && el('a', { href: `#/contas/pagar?id=${p.lancamento_id}` }, 'Conta, baixa e recibo'));
    }), 'Nenhum pagamento neste mês.'),
    porTipo.length > 0 && [el('h2', {}, 'Total do mês por tipo'),
      lista(porTipo.map(([n, v]) => el('li', {}, el('span', {}, n), el('b', {}, moeda(v)))))],
    prestadores.length > 0 && (pode('prest.pagamentos', atual ? 'editar' : 'criar'))
      && (atual ? [el('h2', {}, 'Editar pagamento'), form] : recolhido('Novo pagamento', form)),
  ];
}

async function relatorios(parametros) {
  const ano = parametros.get('ano') ?? hoje().slice(0, 4);
  const [prestadores, tipos, pagos] = await Promise.all([
    dados(supabase.from('prestadores').select().order('nome')),
    dados(supabase.from('tipos_gasto').select().order('nome')),
    dados(supabase.from('pagamentos').select('*, pagamento_itens(*)').gte('referencia', `${ano}-01-01`).lte('referencia', `${ano}-12-31`)),
  ]);
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`);
  const linhas = prestadores.flatMap((p) => tipos.map((t) => {
    const porMes = meses.map((m) => pagos.filter((x) => x.prestador_id === p.id && x.referencia.startsWith(m))
      .flatMap((x) => x.pagamento_itens).filter((i) => i.tipo_gasto_id === t.id).reduce((s, i) => s + centavos(i.valor), 0));
    return { pessoa: p.nome, tipo: t.nome, porMes, total: porMes.reduce((a, b) => a + b, 0) };
  })).filter((l) => l.total);
  const quando = campo('Ano', { type: 'number', min: 2000, max: 2100, value: ano });
  quando.entrada.addEventListener('change', () => { location.hash = `#/equipe/relatorios?ano=${quando.entrada.value}`; });
  return [
    quando.no,
    lista(linhas.map((l) => el('li', {}, el('span', {}, `${l.pessoa}, ${l.tipo}`), el('b', {}, moeda(l.total)),
      el('small', {}, l.porMes.map((v, i) => v && `${String(i + 1).padStart(2, '0')}: ${moeda(v)}`).filter(Boolean).join('; ')))), 'Sem pagamentos no ano.'),
    botoesDeExportacao(`prestadores-${ano}`, [['Pessoa', 'Tipo', ...meses, 'Total'],
      ...linhas.map((l) => [l.pessoa, l.tipo, ...l.porMes.map((v) => v / 100), l.total / 100])]),
  ];
}

export async function telaEquipe(rota, pode, recarregar) {
  const liberadas = ABAS.filter(([, , f]) => pode(f, 'ver'));
  if (!liberadas.length) return [el('h1', {}, 'Sem permissão'), el('p', {}, 'Você não tem acesso a esta área.')];
  const [id] = liberadas.find(([a]) => rota.caminho === `/equipe/${a}`) ?? liberadas[0];
  const tela = { frequencia, cadastro, fechamento, pagamentos, relatorios }[id];
  return [
    el('h1', {}, 'Equipe da casa'),
    abas(liberadas.map(([a, nome]) => [`#/equipe/${a}`, nome]), `#/equipe/${id}`),
    ...[await tela(rota.parametros, pode, recarregar)].flat(),
  ];
}
