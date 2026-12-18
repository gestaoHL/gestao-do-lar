// Percurso da Fase 1: administrador, duas etapas, convite, ativação, permissões e bloqueio.
import { apagarUsuarios, clienteSecreto, codigoTotp, sql } from '../apoio/local.js';
import { abrirNavegador, base } from './navegador.js';

const dominio = 'tela.test';
const senha = 'senha-ficticia-123456';
apagarUsuarios(dominio);
const criado = await clienteSecreto().auth.admin.createUser({ email: `admin@${dominio}`, password: senha, email_confirm: true });
if (criado.error) throw criado.error;
sql(`insert into public.perfis (id, nome, papel) values ('${criado.data.user.id}', 'Pessoa Admin', 'administrador')`);
const n = await abrirNavegador();
const { cdp, js, ate, titulo, preencher, clicar, foto, problemas, esperar } = n;
const passo = (t) => console.log('OK', t);

try {
  await cdp('Page.navigate', { url: base });
  await titulo('Gestão da casa');
  await foto('1-entrar');
  await preencher('E-mail', `admin@${dominio}`);
  await preencher('Senha', senha);
  await clicar('Entrar');
  await titulo('Ative as duas etapas');
  passo('administrador é obrigado a ativar as duas etapas');
  await foto('2-duas-etapas');
  await preencher('Código', codigoTotp(await js(`document.querySelector('code').textContent`)));
  await clicar('Ativar');
  await titulo('Olá, Pessoa Admin');
  passo('entra depois do código');

  await clicar('Usuários');
  await titulo('Usuários');
  await preencher('Nome', 'Pessoa <b>Teste</b>');
  await preencher('E-mail', `cuidador@${dominio}`);
  await preencher('Perfil', 'cuidador');
  await clicar('Gerar link de convite');
  await ate(`!!document.querySelector('[aria-label="Link de ativação"]')`, 'link');
  const link = await js(`document.querySelector('[aria-label="Link de ativação"]').value`);
  passo('convite gera link');
  await foto('3-convite');

  await ate(`document.body.innerText.includes('Pessoa <b>Teste</b>')`, 'nome como texto');
  passo('nome com marcação aparece como texto');
  await clicar('Pessoa <b>Teste</b>');
  await ate(`document.querySelectorAll('fieldset').length === 29`, 'matriz de permissões');
  await foto('4-permissoes', 1100, 800);
  await js(`document.querySelector('[aria-label="Ver: Filhos, Perfil"]').click()`);
  await clicar('Salvar permissões');
  await ate(`document.querySelector('[aria-label="Ver: Filhos, Perfil"]')?.checked && !document.querySelector('button:disabled')`, 'salvar');
  await esperar(800);
  const salvo = sql(`select ver from public.permissoes m join auth.users u on u.id = m.usuario_id where u.email = 'cuidador@${dominio}' and ferramenta_id = 'filhos.perfil'`);
  if (salvo !== 't') throw new Error(`permissão não gravada: ${salvo}`);
  passo('permissão salva no banco');

  await clicar('Auditoria');
  await titulo('Auditoria');
  await foto('5-auditoria', 1100, 800);
  await clicar('Ajustes');
  await titulo('Configurações');
  await preencher('Encerrar', '45');
  await clicar('Salvar');
  await ate(`document.body.innerText.includes('Configuração salva.')`, 'ajuste');
  sql(`update public.configuracoes set valor = '30' where chave = 'sessao_inatividade_minutos'`);
  passo('auditoria e ajustes');

  await clicar('Minha conta');
  await titulo('Minha conta');
  await clicar('Sair');
  await titulo('Gestão da casa');
  await cdp('Page.navigate', { url: link });
  await titulo('Ativar meu acesso');
  await foto('6-ativar');
  await clicar('Ativar meu acesso');
  await titulo('Crie a sua senha');
  await preencher('Nova senha', senha);
  await preencher('Repita', senha);
  await clicar('Salvar senha');
  await titulo('Olá, Pessoa <b>Teste</b>');
  passo('convidado ativa o acesso e entra');
  await foto('7-inicio-cuidador');
  if (await js(`[...document.querySelectorAll('nav a')].some((a) => a.textContent === 'Usuários')`)) throw new Error('cuidador vê administração');
  await cdp('Page.navigate', { url: `${base}#/adm/auditoria` });
  await titulo('Sem permissão');
  passo('cuidador não acessa a administração');

  sql(`update public.perfis set ativo = false where id = (select id from auth.users where email = 'cuidador@${dominio}')`);
  await cdp('Page.navigate', { url: `${base}#/` });
  await titulo('Acesso desativado');
  passo('desativado perde o acesso');
} finally {
  console.log('Erros no console:', problemas.length ? problemas : 'nenhum');
  if (problemas.length) process.exitCode = 1;
  n.fechar();
  apagarUsuarios(dominio);
}
