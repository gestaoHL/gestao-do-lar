# Backup e restauração

## O que guardar
1. **Todo mês, na plataforma** (Sistema → Backup): ZIP com `dados.json`, `dados.xlsx` e os anexos. Não inclui usuários e senhas.
2. **Cópia do banco** (restaura também os usuários), em uma pasta fora do projeto:
   ```bash
   supabase db dump --db-url "$URL" -f papeis.sql --role-only
   supabase db dump --db-url "$URL" -f esquema.sql
   supabase db dump --db-url "$URL" -f dados.sql --use-copy --data-only
   ```
   `$URL` é a *connection string* do painel (Connect). Os arquivos têm dados sensíveis: nunca vão para o GitHub.

## Restaurar num projeto novo
```bash
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file papeis.sql --file esquema.sql \
  --command 'SET session_replication_role = replica' \
  --file dados.sql --dbname "$URL_NOVO"
```
Depois: `bash scripts/implantar.sh <ref-novo>` (funções), ajuste a autenticação (`IMPLANTACAO.md`), reenvie os anexos do ZIP para os buckets `anexos`, `atestados` e `filhos` com os mesmos caminhos, e publique a página com o novo endereço e chave.

## O que foi testado
- **Testado:** o ZIP contém todas as tabelas e os anexos (`testes/tela/backup.js`); cópia do banco **local** restaurada numa base temporária, com o mesmo número de linhas nas 48 tabelas (`scripts/testar-restauracao.sh`). O `pg_restore` emite avisos (147 no ensaio) sobre objetos internos do Supabase.
- **Não testado:** o roteiro `supabase db dump` + `psql` contra um projeto novo na nuvem e o reenvio dos anexos. Faça um ensaio antes de depender dele.
