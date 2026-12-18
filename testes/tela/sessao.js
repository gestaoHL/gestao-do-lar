// Entra como administrador fictício e ativa as duas etapas.
import { apagarUsuarios, clienteSecreto, codigoTotp, sql } from '../apoio/local.js';
import { abrirNavegador } from './navegador.js';

export async function entrarComoAdmin(dominio, nome) {
  const senha = 'senha-ficticia-123456';
  apagarUsuarios(dominio);
  const criado = await clienteSecreto().auth.admin.createUser({ email: `admin@${dominio}`, password: senha, email_confirm: true });
  if (criado.error) throw criado.error;
  sql(`insert into public.perfis (id, nome, papel) values ('${criado.data.user.id}', '${nome}', 'administrador')`);
  const n = await abrirNavegador();
  await n.ir('');
  await n.titulo('Gestão da casa');
  await n.preencher('E-mail', `admin@${dominio}`);
  await n.preencher('Senha', senha);
  await n.clicar('Entrar');
  await n.titulo('Ative as duas etapas');
  await n.preencher('Código', codigoTotp(await n.js(`document.querySelector('code').textContent`)));
  await n.clicar('Ativar');
  await n.titulo(`Olá, ${nome}`);
  n.texto = (t) => n.ate(`document.body.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(t)})`, t);
  n.abrir = (r) => n.js(`[...document.querySelectorAll('summary')].find((s) => s.textContent === ${JSON.stringify(r)}).click()`);
  return n;
}
