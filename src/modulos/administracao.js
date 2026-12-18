import { confirmar, dataBr, lista } from '../componentes/comuns.js';
import { campo, el, formulario, selecao } from '../componentes/dom.js';
import { dataHora, montarLink } from '../nucleo/regras.js';
import { dados, supabase } from '../nucleo/supabase.js';

const PAPEIS = [
  ['gestor', 'Gestor da casa'], ['cuidador', 'Cuidador(a)'], ['prestador', 'Prestador(a)'],
  ['consulta', 'Consulta'], ['administrador', 'Administrador'],
];
const nomePapel = Object.fromEntries(PAPEIS);
const ACOES = [['ver', 'Ver'], ['criar', 'Criar'], ['editar', 'Editar'], ['excluir', 'Excluir'], ['aprovar', 'Aprovar']];

const chamar = (body) => dados(supabase.functions.invoke('acesso', { body }));

function mostrarLink(destino, resposta) {
  const link = montarLink(location.origin + location.pathname, resposta);
  destino.replaceChildren(
    el('p', { role: 'status' }, 'Link criado. Envie só para a própria pessoa: ele vale uma única vez e por pouco tempo.'),
    el('input', { readonly: true, value: link, 'aria-label': 'Link de ativação' }),
    el('button', { type: 'button', onclick: async (e) => {
      await navigator.clipboard.writeText(link);
      e.target.textContent = 'Copiado';
    } }, 'Copiar'),
    el('a', {
      class: 'botao', target: '_blank', rel: 'noopener noreferrer',
      href: `https://wa.me/?text=${encodeURIComponent(link)}`,
    }, 'Enviar por WhatsApp'),
  );
}

export async function telaUsuarios() {
  const lista = el('ul', { class: 'lista' });
  const listar = async () => {
    const perfis = await dados(supabase.from('perfis').select().order('nome'));
    lista.replaceChildren(...perfis.map((p) => el('li', {},
      el('a', { href: `#/adm/usuarios?id=${p.id}` }, p.nome),
      el('small', {}, nomePapel[p.papel] + (p.ativo ? '' : ', desativado')))));
  };
  await listar();
  const nome = campo('Nome', { required: true, maxlength: 120, autocomplete: 'off' });
  const email = campo('E-mail', { type: 'email', required: true, autocomplete: 'off' });
  const papel = selecao('Perfil', PAPEIS, 'consulta');
  const saida = el('div', { class: 'link' });
  return [
    el('h1', {}, 'Usuários'),
    lista,
    el('h2', {}, 'Convidar pessoa'),
    formulario('Gerar link de convite', async () => {
      mostrarLink(saida, await chamar({
        acao: 'convidar', nome: nome.entrada.value, email: email.entrada.value, papel: papel.entrada.value,
      }));
      await listar();
    }, nome.no, email.no, papel.no),
    saida,
  ];
}

export async function telaUsuario(id, meuId, recarregar) {
  const [perfil] = await dados(supabase.from('perfis').select().eq('id', id));
  if (!perfil) return [el('h1', {}, 'Usuário não encontrado')];
  const voltar = el('a', { href: '#/adm/usuarios' }, 'Voltar para usuários');
  if (id === meuId) {
    return [voltar, el('h1', {}, perfil.nome),
      el('p', {}, 'Ninguém altera o próprio perfil, status ou permissões. Peça a outro administrador.')];
  }
  const [ferramentas, atuais] = await Promise.all([
    dados(supabase.from('ferramentas').select('id, nome, modulos(nome, ordem)').neq('modulo_id', 'adm').order('id')),
    dados(supabase.from('permissoes').select().eq('usuario_id', id)),
  ]);
  ferramentas.sort((a, b) => a.modulos.ordem - b.modulos.ordem);

  const nome = campo('Nome', { required: true, maxlength: 120, value: perfil.nome });
  const papel = selecao('Perfil', PAPEIS, perfil.papel);
  const ativo = el('input', { type: 'checkbox', checked: perfil.ativo });
  const marcas = ferramentas.map((f) => {
    const linha = atuais.find((p) => p.ferramenta_id === f.id);
    const caixas = ACOES.map(([acao, rotulo]) => [acao, el('input', {
      type: 'checkbox', checked: linha?.[acao], 'aria-label': `${rotulo}: ${f.modulos.nome}, ${f.nome}`,
    }), rotulo]);
    return { f, caixas };
  });
  const saida = el('div', { class: 'link' });
  const [filhos, atribuidos] = await Promise.all([
    dados(supabase.from('filhos').select('id, nome').order('nome')),
    dados(supabase.from('filhos_atribuidos').select().eq('usuario_id', id)),
  ]);
  const escopo = filhos.map((f) => {
    const caixa = el('input', { type: 'checkbox', checked: atribuidos.some((a) => a.filho_id === f.id) });
    caixa.addEventListener('change', async () => {
      await dados(caixa.checked
        ? supabase.from('filhos_atribuidos').insert({ usuario_id: id, filho_id: f.id })
        : supabase.from('filhos_atribuidos').delete().eq('usuario_id', id).eq('filho_id', f.id));
    });
    return el('label', { class: 'marca' }, caixa, f.nome);
  });

  return [
    voltar,
    el('h1', {}, perfil.nome),
    formulario('Salvar dados', async () => {
      await dados(supabase.from('perfis').update({
        nome: nome.entrada.value.trim(), papel: papel.entrada.value, ativo: ativo.checked,
      }).eq('id', id));
      recarregar();
    }, nome.no, papel.no, el('label', { class: 'marca' }, ativo, 'Acesso ativo')),

    el('h2', {}, 'Permissões'),
    perfil.papel === 'administrador'
      ? el('p', {}, 'O administrador tem acesso a tudo.')
      : [
        formulario('Salvar permissões', async () => {
          await dados(supabase.from('permissoes').upsert(marcas.map(({ f, caixas }) => ({
            usuario_id: id,
            ferramenta_id: f.id,
            ...Object.fromEntries(caixas.map(([acao, caixa]) => [acao, caixa.checked])),
          }))));
          recarregar();
        }, marcas.map(({ f, caixas }) => el('fieldset', {},
          el('legend', {}, `${f.modulos.nome}: ${f.nome}`),
          caixas.map(([, caixa, rotulo]) => el('label', { class: 'marca' }, caixa, rotulo))))),
        formulario('Voltar ao padrão do perfil salvo', async () => {
          await dados(supabase.rpc('aplicar_modelo', { usuario: id }));
          recarregar();
        }),
      ],

    escopo.length > 0 && [el('h2', {}, 'Filhos atribuídos'),
      el('p', {}, 'Cuidador(a) vê só os marcados. Para os demais perfis, nenhum marcado significa todos.'), escopo],

    el('h2', {}, 'Senha'),
    formulario('Gerar link para nova senha', async () => {
      mostrarLink(saida, await chamar({ acao: 'redefinir', usuario_id: id }));
    }),
    saida,
  ];
}

export async function telaAuditoria() {
  const [linhas, perfis] = await Promise.all([
    dados(supabase.from('auditoria').select().order('id', { ascending: false }).limit(100)),
    dados(supabase.from('perfis').select('id, nome')),
  ]);
  const nomes = Object.fromEntries(perfis.map((p) => [p.id, p.nome]));
  const operacao = { INSERT: 'Inclusão', UPDATE: 'Alteração', DELETE: 'Exclusão' };
  return [
    el('h1', {}, 'Auditoria'),
    el('p', {}, 'Os 100 registros mais recentes. Nada aqui pode ser alterado ou apagado.'),
    linhas.length === 0 ? el('p', {}, 'Ainda não há registros.') : el('ul', { class: 'lista' },
      linhas.map((l) => el('li', {}, el('details', {},
        el('summary', {}, `${dataHora(l.quando)}: ${operacao[l.operacao]} em ${l.tabela}, por ${nomes[l.quem] ?? 'sistema'}`),
        el('pre', {}, JSON.stringify({ antes: l.antes, depois: l.depois }, null, 2)))))),
  ];
}

export async function telaConfiguracoes(recarregar) {
  const [linha] = await dados(supabase.from('configuracoes').select().eq('chave', 'sessao_inatividade_minutos'));
  const minutos = campo('Encerrar a sessão após quantos minutos sem uso (5 a 480)', {
    type: 'number', min: 5, max: 480, step: 1, required: true, value: linha?.valor ?? 30,
  });
  const aviso = el('p', { role: 'status' });
  const [apuracao] = await dados(supabase.from('configuracoes').select().eq('chave', 'fechamento_dia_inicio'));
  const dia = campo('Dia em que começa o período de apuração (1 = mês civil)', {
    type: 'number', min: 1, max: 28, required: true, value: apuracao?.valor ?? 1,
  });
  const [tipos, feriados] = await Promise.all([
    dados(supabase.from('tipos_gasto').select().order('nome')),
    dados(supabase.from('feriados').select().order('data')),
  ]);
  const tipo = campo('Novo tipo de gasto', { required: true, maxlength: 60 });
  const data = campo('Data do feriado', { type: 'date', required: true });
  const nomeFeriado = campo('Nome do feriado', { required: true, maxlength: 80 });
  const listaTipos = el('ul', { class: 'lista' }, tipos.map((t) => el('li', {}, el('span', {}, t.nome),
    confirmar(t.ativo ? 'Desativar' : 'Reativar', async () => {
      await dados(supabase.from('tipos_gasto').update({ ativo: !t.ativo }).eq('id', t.id));
      recarregar();
    }))));
  return [el('h1', {}, 'Configurações'), formulario('Salvar', async () => {
    for (const [chave, valor] of [['sessao_inatividade_minutos', minutos], ['fechamento_dia_inicio', dia]]) {
      await dados(supabase.from('configuracoes').update({ valor: Number(valor.entrada.value) }).eq('chave', chave));
    }
    aviso.textContent = 'Configuração salva.';
  }, minutos.no, dia.no), aviso,
  el('h2', {}, 'Tipos de gasto com prestadores'), listaTipos,
  formulario('Adicionar tipo', async () => {
    await dados(supabase.from('tipos_gasto').insert({ nome: tipo.entrada.value.trim() }));
    recarregar();
  }, tipo.no),
  el('h2', {}, 'Feriados'),
  lista(feriados.map((f) => el('li', {}, el('span', {}, `${dataBr(f.data)}: ${f.nome}`), confirmar('Remover', async () => {
    await dados(supabase.from('feriados').delete().eq('data', f.data));
    recarregar();
  }))), 'Nenhum feriado cadastrado.'),
  formulario('Adicionar feriado', async () => {
    await dados(supabase.from('feriados').insert({ data: data.entrada.value, nome: nomeFeriado.entrada.value.trim() }));
    recarregar();
  }, data.no, nomeFeriado.no)];
}
