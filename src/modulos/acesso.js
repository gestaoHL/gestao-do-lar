// Entrar, ativar o acesso e verificação em duas etapas.
import { campo, el, formulario } from '../componentes/dom.js';
import { dados, supabase } from '../nucleo/supabase.js';

const DEFINIR = 'definir-senha';
export const precisaDefinirSenha = () => sessionStorage.getItem(DEFINIR) === '1';
const esquecerDefinicao = () => sessionStorage.removeItem(DEFINIR);

export async function sair() {
  esquecerDefinicao();
  const antes = location.hash;
  await supabase.auth.signOut({ scope: 'local' });
  // Se a pessoa já abriu outro endereço (um link de ativação), não a tira de lá.
  if (location.hash === antes) location.hash = '#/';
}

const cartao = (titulo, ...filhos) => el('main', { class: 'cartao' }, el('h1', {}, titulo), ...filhos);
const botaoSair = () => el('button', { type: 'button', class: 'discreto', onclick: sair }, 'Sair');

export function telaEntrar(aviso) {
  const email = campo('E-mail', { type: 'email', autocomplete: 'username', required: true });
  const senha = campo('Senha', { type: 'password', autocomplete: 'current-password', required: true });
  return cartao('Gestão da casa', aviso && el('p', { role: 'status' }, aviso),
    formulario('Entrar', async () => {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.entrada.value, password: senha.entrada.value,
      });
      if (error) throw new Error('E-mail ou senha não conferem. Se esqueceu a senha, peça um novo link ao administrador.');
    }, email.no, senha.no));
}

export function telaAtivar(parametros) {
  // O token só é usado no clique: a pré-visualização do WhatsApp não o consome.
  return cartao('Ativar meu acesso',
    el('p', {}, 'Toque no botão para confirmar que é você e criar a sua senha.'),
    formulario('Ativar meu acesso', async () => {
      sessionStorage.setItem(DEFINIR, '1');
      const { error } = await supabase.auth.verifyOtp({
        token_hash: parametros.get('t') ?? '', type: parametros.get('tipo') ?? 'invite',
      });
      if (error) {
        esquecerDefinicao();
        throw new Error('Este link expirou ou já foi usado. Peça um novo ao administrador.');
      }
      location.hash = '#/';
    }));
}

export function telaDefinirSenha(concluir) {
  const senha = campo('Nova senha (12 caracteres ou mais)', {
    type: 'password', autocomplete: 'new-password', minlength: 12, required: true,
  });
  const repetida = campo('Repita a senha', { type: 'password', autocomplete: 'new-password', required: true });
  return cartao('Crie a sua senha', formulario('Salvar senha', async () => {
    if (senha.entrada.value !== repetida.entrada.value) throw new Error('As duas senhas estão diferentes.');
    const { error } = await supabase.auth.updateUser({ password: senha.entrada.value });
    if (error) throw new Error('A senha não foi aceita. Use pelo menos 12 caracteres, diferentes da senha anterior.');
    await supabase.auth.signOut({ scope: 'others' });
    esquecerDefinicao();
    concluir();
  }, senha.no, repetida.no), botaoSair());
}

const campoCodigo = () => campo('Código de 6 dígitos', {
  inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{6}', maxlength: 6, required: true,
});

async function conferir(factorId, code, concluir) {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw new Error('Código incorreto ou vencido. Digite o código atual do aplicativo.');
  concluir();
}

export async function telaConfirmarCodigo(concluir) {
  const fatores = await dados(supabase.auth.mfa.listFactors());
  const codigo = campoCodigo();
  return cartao('Verificação em duas etapas',
    el('p', {}, 'Abra o seu aplicativo autenticador e digite o código.'),
    formulario('Confirmar', () => conferir(fatores.totp[0].id, codigo.entrada.value, concluir), codigo.no),
    botaoSair());
}

export async function telaCadastrarCodigo(concluir) {
  // Sobras de tentativas não concluídas impedem um novo cadastro.
  const fatores = await dados(supabase.auth.mfa.listFactors());
  for (const f of fatores.all.filter((f) => f.status !== 'verified')) {
    await dados(supabase.auth.mfa.unenroll({ factorId: f.id }));
  }
  const fator = await dados(supabase.auth.mfa.enroll({ factorType: 'totp' }));
  const codigo = campoCodigo();
  return cartao('Ative as duas etapas',
    el('p', {}, 'No aplicativo autenticador, leia o desenho abaixo. Depois digite o código que aparecer.'),
    el('img', { class: 'qr', src: fator.totp.qr_code, alt: 'Código QR para o aplicativo autenticador' }),
    el('p', {}, 'Sem câmera? Digite esta chave: ', el('code', {}, fator.totp.secret)),
    formulario('Ativar', () => conferir(fator.id, codigo.entrada.value, concluir), codigo.no),
    botaoSair());
}

export const telaBloqueio = (titulo, texto) => cartao(titulo, el('p', {}, texto), botaoSair());
