# Implantação

## Banco e funções
```bash
SUPABASE_ACCESS_TOKEN=... bash scripts/implantar.sh <ref-do-projeto> --dry-run
SUPABASE_ACCESS_TOKEN=... bash scripts/implantar.sh <ref-do-projeto>
```
Se o envio do banco expirar por tempo, tente de novo. O token nunca vai para arquivo do projeto e deve ser revogado depois.

## Autenticação (painel do Supabase)
Cadastro público desativado, senha mínima de 12 caracteres, TOTP ligado e *Site URL* igual ao endereço publicado.

## Primeiro administrador (uma única vez)
1. Painel do Supabase → Authentication → Users → **Add user**: seu e-mail, uma senha com 12 caracteres ou mais, marcando *Auto Confirm User*.
2. SQL Editor, trocando o e-mail e o nome:
   ```sql
   select privado.criar_primeiro_administrador('voce@exemplo.com', 'Seu nome');
   ```
3. Entre na plataforma e ative as duas etapas. O procedimento deixa de funcionar depois do primeiro administrador.

## Página
```bash
VITE_SUPABASE_URL=https://<ref>.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_... npm run build
```
O conteúdo de `dist/` é enviado ao branch `gh-pages`. A chave publishable é pública por natureza.
