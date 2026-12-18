// Gera o backup pela tela e confere o ZIP: todas as tabelas do banco e os anexos.
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { apagarUsuarios, clienteSecreto, sql } from '../apoio/local.js';
import { pasta } from './navegador.js';
import { entrarComoAdmin } from './sessao.js';

const dominio = 'backup-tela.test';
const destino = join(pasta, `baixados-${process.pid}`);
// Um anexo fictício, para conferir que os arquivos entram no ZIP.
const conta = 'c0000000-0000-0000-0000-000000000001';
const caminho = `${conta}/teste-backup.pdf`;
const limpar = () => sql(`delete from public.anexos where lancamento_id = '${conta}'; delete from public.lancamentos where id = '${conta}';`);
limpar();
sql(`insert into public.lancamentos (id, tipo, descricao, valor, competencia, vencimento)
  values ('${conta}', 'despesa', 'Backup (tela)', 1, '2026-01-01', '2026-01-10');
  insert into public.anexos (lancamento_id, tipo, nome, caminho) values ('${conta}', 'outro', 'teste.pdf', '${caminho}');`);
const envio = await clienteSecreto().storage.from('anexos').upload(caminho, Buffer.from('%PDF-ficticio'), { contentType: 'application/pdf', upsert: true });
if (envio.error) throw envio.error;
const n = await entrarComoAdmin(dominio, 'Pessoa Backup');
try {
  await n.cdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: destino });
  await n.ir('#/adm/backup');
  await n.titulo('Backup');
  await n.clicar('Baixar backup completo');
  await n.texto('Backup baixado.');
  await n.esperar(1500);
  const nome = readdirSync(destino).find((f) => f.endsWith('.zip'));
  const zip = unzipSync(readFileSync(join(destino, nome)));
  const tabelas = Object.keys(JSON.parse(strFromU8(zip['dados.json']))).sort();
  const noBanco = sql("select tablename from pg_tables where schemaname = 'public' order by 1").split(/\r?\n/).sort();
  const faltando = noBanco.filter((t) => !tabelas.includes(t));
  if (faltando.length) throw new Error(`Tabelas fora do backup: ${faltando}`);
  if (!zip['dados.xlsx']?.length) throw new Error('Sem XLSX no backup.');
  if (strFromU8(zip[`arquivos/anexos/${caminho}`] ?? new Uint8Array()) !== '%PDF-ficticio') throw new Error('Anexo ausente ou diferente.');
  console.log(`OK backup com ${tabelas.length} tabelas, XLSX e ${Object.keys(zip).length - 2} anexo(s)`);
} finally {
  console.log('Erros no console:', n.problemas.length ? n.problemas : 'nenhum');
  if (n.problemas.length) process.exitCode = 1;
  n.fechar();
  sql("update public.configuracoes set valor = 'null' where chave = 'ultimo_backup'");
  apagarUsuarios(dominio);
  limpar();
  await clienteSecreto().storage.from('anexos').remove([caminho]);
  rmSync(destino, { recursive: true, force: true });
}
