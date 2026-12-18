// Apoio aos testes que usam o Supabase LOCAL. Nunca apontar para o projeto real.
import { execSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const status = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const env = Object.fromEntries([...status.matchAll(/^(\w+)="(.*)"$/gm)].map((m) => [m[1], m[2]]));

export const url = env.API_URL;
export const publicavel = env.PUBLISHABLE_KEY;
if (!url?.startsWith('http://127.0.0.1')) throw new Error('Estes testes só rodam no Supabase local.');

const semSessao = { auth: { persistSession: false, autoRefreshToken: false } };
export const cliente = () => createClient(url, publicavel, semSessao);
export const clienteSecreto = () => createClient(url, env.SECRET_KEY, semSessao);

export function sql(comando) {
  return execSync('docker exec -i supabase_db_Gestao_do_lar psql -U postgres -v ON_ERROR_STOP=1 -qtA', {
    input: comando, encoding: 'utf8',
  }).trim();
}

export function codigoTotp(segredo) {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...segredo.replace(/=+$/, '')].map((c) => alfabeto.indexOf(c).toString(2).padStart(5, '0')).join('');
  const chave = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hmac = createHmac('sha1', chave).update(contador).digest();
  const i = hmac[hmac.length - 1] & 15;
  return String((hmac.readUInt32BE(i) & 0x7fffffff) % 1e6).padStart(6, '0');
}

export async function ativarDuasEtapas(c) {
  const fator = await c.auth.mfa.enroll({ factorType: 'totp' });
  if (fator.error) throw fator.error;
  const r = await c.auth.mfa.challengeAndVerify({ factorId: fator.data.id, code: codigoTotp(fator.data.totp.secret) });
  if (r.error) throw r.error;
}

export function apagarUsuarios(dominio) {
  sql(`begin;
    alter table public.perfis disable trigger proteger_ultimo_administrador;
    delete from auth.users where email like '%@${dominio}';
    alter table public.perfis enable trigger proteger_ultimo_administrador;
    commit;`);
}
