# Plataforma de gestão da casa

- Tudo em português do Brasil: interface, mensagens, documentação, tabelas e commits. Nomes SQL sem acento.
- Repositório PÚBLICO: só dados fictícios. Nunca nomes reais, CPF, valores, documentos, dumps ou backups.
- Trabalho por fases, em branches. Ao fim de cada uma: testes, commit, relatório e roteiro de 10 minutos.
- Sem cálculo de folha, tributo ou alíquota (módulo Prestadores só registra).
- Toda regra de acesso vale no banco (RLS + GRANT explícito). Tabela nova exige RLS, grants e teste.
- Dinheiro: numeric(14,2) no banco, centavos inteiros no JS. Durações em minutos inteiros.
- Texto do usuário: textContent, nunca innerHTML.
- Consultar a documentação atual do Supabase/GitHub antes de chaves, auth, permissões e publicação.
- Confirmar antes de ação destrutiva no banco ou no repositório.

## Comandos
- `npm run lint`, `npm test`, `npm run build`
- `npx supabase start`, `npm run banco:recriar` (apaga o banco LOCAL), `npm run banco:testar`
