import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apagarUsuarios, ativarDuasEtapas, cliente, clienteSecreto, sql } from '../apoio/local.js';

const dominio = 'integracao.test';
const senha = 'senha-ficticia-123456';
const admin = cliente();
let adminId;

const chamar = (c, body) => c.functions.invoke('acesso', { body });
const codigoHttp = (r) => r.error?.context?.status;

beforeAll(async () => {
  apagarUsuarios(dominio);
  const criado = await clienteSecreto().auth.admin.createUser({
    email: `admin@${dominio}`, password: senha, email_confirm: true,
  });
  if (criado.error) throw criado.error;
  adminId = criado.data.user.id;
  sql(`insert into public.perfis (id, nome, papel) values ('${adminId}', 'Pessoa Admin', 'administrador')`);
  await admin.auth.signInWithPassword({ email: `admin@${dominio}`, password: senha });
});

afterAll(() => apagarUsuarios(dominio));

describe('Edge Function de acesso', () => {
  const email = `cuidador@${dominio}`;
  const pessoa = cliente();
  let convite;

  it('recusa quem não se identifica', async () => {
    const r = await chamar(cliente(), { acao: 'convidar', email, nome: 'X', papel: 'consulta' });
    expect(codigoHttp(r)).toBe(403);
  });

  it('recusa administrador sem as duas etapas', async () => {
    const r = await chamar(admin, { acao: 'convidar', email, nome: 'X', papel: 'consulta' });
    expect(codigoHttp(r)).toBe(403);
  });

  it('administrador com duas etapas convida e recebe o token', async () => {
    await ativarDuasEtapas(admin);
    const r = await chamar(admin, { acao: 'convidar', email, nome: 'Pessoa C', papel: 'cuidador' });
    expect(r.error).toBeNull();
    convite = r.data;
    expect(convite.tipo).toBe('invite');
    expect(convite.token.length).toBeGreaterThan(20);
    expect(sql(`select papel from public.perfis p join auth.users u using (id) where u.email = '${email}'`))
      .toBe('cuidador');
  });

  it('o convidado ativa o acesso, define a senha e entra', async () => {
    const ativado = await pessoa.auth.verifyOtp({ token_hash: convite.token, type: convite.tipo });
    expect(ativado.error).toBeNull();
    expect((await pessoa.auth.updateUser({ password: senha })).error).toBeNull();
    expect((await cliente().auth.signInWithPassword({ email, password: senha })).error).toBeNull();
  });

  it('o link não vale duas vezes', async () => {
    const r = await cliente().auth.verifyOtp({ token_hash: convite.token, type: convite.tipo });
    expect(r.error).not.toBeNull();
  });

  it('não repete e-mail', async () => {
    const r = await chamar(admin, { acao: 'convidar', email, nome: 'Outra', papel: 'consulta' });
    expect(codigoHttp(r)).toBe(409);
  });

  it('recusa papel desconhecido sem criar usuário', async () => {
    const r = await chamar(admin, { acao: 'convidar', email: `x@${dominio}`, nome: 'X', papel: 'dono' });
    expect(codigoHttp(r)).toBe(400);
    expect(sql(`select count(*) from auth.users where email = 'x@${dominio}'`)).toBe('0');
  });

  it('usuário comum não convida', async () => {
    const r = await chamar(pessoa, { acao: 'convidar', email: `y@${dominio}`, nome: 'Y', papel: 'administrador' });
    expect(codigoHttp(r)).toBe(403);
  });

  it('redefine a senha pelo mesmo mecanismo', async () => {
    const id = sql(`select id from auth.users where email = '${email}'`);
    const r = await chamar(admin, { acao: 'redefinir', usuario_id: id });
    expect(r.error).toBeNull();
    const c = cliente();
    expect((await c.auth.verifyOtp({ token_hash: r.data.token, type: r.data.tipo })).error).toBeNull();
    expect((await c.auth.updateUser({ password: 'outra-senha-654321' })).error).toBeNull();
    expect((await cliente().auth.signInWithPassword({ email, password: 'outra-senha-654321' })).error).toBeNull();
  });

  it('administrador não gera link para si', async () => {
    const r = await chamar(admin, { acao: 'redefinir', usuario_id: adminId });
    expect(codigoHttp(r)).toBe(403);
  });

  it('cadastro público continua desativado', async () => {
    const r = await cliente().auth.signUp({ email: `z@${dominio}`, password: senha });
    expect(r.error).not.toBeNull();
  });
});
