# Decisões

## Fase 0 (adotadas do plano; corrigíveis)
1. GitHub: conta `gestaoHL`, repositório público, autor de commit genérico.
2. Supabase: plano gratuito, com exportação semanal.
3. Compra parcelada: cada parcela conta no mês da fatura.
4. Pagamentos de prestadores em Contas: detalhes restritos a quem vê "Pagamentos".
5. Relatório de despesas usa a data da compra; fluxo de caixa usa o pagamento da fatura.
6. Arquivos são baixados com a sessão autenticada, sem link durável.
7. Administrador precisa de `aal2` para qualquer dado, não só na administração.
8. Orçamento no Painel entra na Fase 5; até lá "cartão" é só um rótulo.

## Fase 1
9. Inatividade controlada no banco (`privado.atividade_sessao`), padrão 30 minutos.
10. Senha com no mínimo 12 caracteres (proteção contra senha vazada é recurso pago).
11. Ferramentas do módulo Administração são exclusivas do papel administrador.
12. Quem ativa as duas etapas passa a precisar delas também no banco, mesmo sem ser administrador.
13. Tempo de inatividade aceito: de 5 a 480 minutos, garantido por restrição no banco.
14. Link de convite ou de nova senha vale 1 hora e uma única vez (padrão do Supabase).
15. Publicação provisória pelo branch `gh-pages` até a conta ter a permissão `workflow` para o GitHub Actions.
16. O projeto Supabase criado fica em us-east-2 (Ohio); o plano previa São Paulo. Mudar exige outro projeto, e é mais fácil antes de haver dados.

## Fases 2 e 3
17. Favorecido é texto livre, sem cadastro próprio.
18. Conta gerada por pagamento de prestador é restrita: aparece só para quem vê "Pagamentos".
19. Diferença de intervalo não gera sugestão de atraso ou hora extra; lança-se a ocorrência manualmente.
20. Exportações em CSV e impressão (PDF pelo navegador), sem biblioteca de XLSX.

## Fases 4 a 6
21. Cuidador(a) vê só os filhos atribuídos; os demais perfis veem todos, salvo se houver atribuição.
22. Cada parcela do cartão é uma despesa no mês da fatura; pagar a fatura só registra a baixa.
23. Importação aceita OFX e CSV com as colunas Data, Descrição (ou Histórico) e Valor.
24. CI fica em `docs/ci/` até a conta ter a permissão `workflow`.
25. Layout de ERP (substitui a proposta visual): menu lateral com grupo Cadastros, painéis em colunas, tema claro por padrão.
