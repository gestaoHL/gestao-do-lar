# Fase 0: plano da plataforma de gestão da casa

Plano aprovado antes do início. Respostas adotadas em `DECISOES.md`.

## 1. Dúvidas que impedem o início
1. **GitHub:** uso a conta `gestaoHL`, com repositório **público**? No plano gratuito, Pages e proteção da `main` só valem em repositório público. Recomendo que sim, com autor de commit genérico, para seu nome não ficar no histórico.
2. **Supabase:** plano gratuito ou Pro (pago)? Recomendo começar no gratuito, com exportação semanal, sabendo das limitações do item 2.
3. **Compra parcelada no cartão:** o orçamento e os relatórios contam o total na data da compra ou cada parcela no mês da fatura? Recomendo cada parcela no seu mês.
4. **Salários em Contas:** quem vê "Contas a pagar" deve ver os pagamentos de prestadores com nome e valor? Recomendo marcá-los como restritos: só quem também vê "Pagamentos" enxerga os detalhes.

## 2. Contradições e riscos

### Plano gratuito e hospedagem
- O projeto pausa após 1 semana sem atividade e precisa ser reativado no painel.
- Não há backup automático. Limites: banco 500 MB, arquivos 1 GB, tráfego 5 GB, 2 projetos.
- Encerramento por inatividade é recurso Pro. Proposta: controlar na aplicação e também no banco, pela hora da última atividade da sessão.
- Verificação de senha vazada também é Pro. Proposta: exigir senha longa.
- No GitHub Pages, todos os sites da mesma conta dividem a mesma origem e o armazenamento do navegador. Use uma conta só para este projeto (ou um domínio próprio).
- No Pages, a CSP só pode ir em `<meta>`, sem proteção `frame-ancestors`.

### Especificação
- A Fase 2 entrega o Painel com comparação de orçamento, mas Orçamento é da Fase 5. O bloco entra na Fase 5.
- "Forma de pagamento: cartão" existe na Fase 2, e Cartões só na Fase 5. Até lá, será apenas um rótulo.
- "Compra no cartão é despesa na compra" conflita com o fluxo de caixa. Proposta: relatório de despesas usa a compra; fluxo de caixa usa o pagamento da fatura.
- "Desativado perde o acesso na hora": um link assinado já emitido vale até expirar. Proposta: baixar arquivos com a sessão autenticada, sem link durável.
- RLS protege linhas, não colunas. CPF, Pix, dados bancários, motivo de atestado, ficha de emergência e valores ficam em tabelas separadas.
- Os valores de antes e depois na auditoria contêm dados sensíveis. Só o administrador lê.
- Exportar JSON/XLSX não restaura os usuários do Auth. A restauração completa usará também `supabase db dump`.
- O administrador exige TOTP: proponho exigir `aal2` em **tudo** o que ele acessa, não só na administração.

### Cuidados técnicos confirmados na documentação
- Tabelas novas em `public` podem nascer com todos os privilégios para `anon` e `authenticated`. A primeira migração revoga e concede só o necessário, com teste.
- As chaves legadas serão descontinuadas no início de 2027. Usaremos só `sb_publishable_` e `sb_secret_`.
- Com as chaves novas, as Edge Functions usam `verify_jwt = false` e validam usuário, papel e `aal2` no próprio código.
- O link de ativação tem validade curta (vou confirmar o máximo na Fase 1). O token só é consumido no clique.

## 3. Modelo de dados

```mermaid
erDiagram
  perfis ||--o{ permissoes : tem
  modulos ||--o{ ferramentas : contem
  ferramentas ||--o{ permissoes : libera
  categorias ||--o{ lancamentos : classifica
  lancamentos ||--o{ baixas : recebe
  contas_financeiras ||--o{ baixas : origem
  cartoes ||--o{ faturas : gera
  faturas ||--o{ lancamentos : agrupa
  prestadores ||--o{ horarios_previstos : possui
  prestadores ||--o{ registros_diarios : possui
  prestadores ||--o{ ocorrencias : possui
  prestadores ||--o{ pagamentos : recebe
  pagamentos ||--|{ pagamento_itens : distribui
  pagamentos ||--|| lancamentos : gera
  filhos ||--o{ compromissos : agenda
  filhos ||--o{ custos_filhos : tem
  custos_filhos ||--|| lancamentos : gera
  perfis ||--o{ filhos_atribuidos : cuida
  filhos ||--o{ filhos_atribuidos : visivel
```

Cada item traz a tabela e a ferramenta exigida. A ação (ver, criar, editar, excluir, aprovar) segue a operação.

### Acesso e sistema
- `perfis`, `permissoes`, `perfis_modelo`, `perfil_modelo_permissoes`: `adm.usuarios` (cada um lê só o próprio).
- `modulos`, `ferramentas`: leitura por usuário ativo; gravação só por migração.
- `configuracoes`, `feriados`: `adm.configuracoes`. `auditoria`: `adm.auditoria`, sem alterar nem excluir.
- `anexos` (e Storage): a permissão do registro dono. `alerta_preferencias`: o próprio usuário. Os alertas são calculados.

### Contas
- `categorias`, `favorecidos`, `lancamentos`, `baixas` (multa, juros, desconto): `contas.pagar` ou `contas.receitas`, conforme o tipo.
- `recorrencias`: `contas.recorrentes`. `parcelamentos`: `contas.parcelamentos`.
- `contas_financeiras`, `transferencias`: `contas.carteiras`.
- `cartoes`, `faturas`, `compras_cartao`: `contas.cartoes`. `orcamentos`: `contas.orcamento`.
- `importacoes`, `importacao_itens`: `contas.importacao`.

### Prestadores
- `prestadores`, `prestador_sensivel` (CPF, Pix, banco): `prest.cadastro`; o sensível só é revelado com editar.
- `horarios_previstos`: `prest.horario`. `registros_diarios`: `prest.registro`.
- `ocorrencias`: `prest.ocorrencias`. `atestado_detalhe` (motivo, anexo): `prest.atestado`.
- `fechamentos`, `fechamento_versoes`: `prest.fechamento`.
- `tipos_gasto`: `adm.configuracoes`. `pagamentos`, `pagamento_itens`: `prest.pagamentos`. `diarias`: `prest.diarias`.

### Filhos (sempre limitado aos filhos atribuídos, quando houver atribuição)
- `filhos`, `filhos_atribuidos`: `filhos.perfil` (a atribuição é do administrador). `ficha_emergencia`: `filhos.emergencia`.
- `compromissos`, `compromisso_excecoes`, `recessos`: `filhos.agenda`.
- `anos_letivos`, `grade`, `professores`, `comunicados`, `autorizacoes`: `filhos.escola`.
- `tarefas_avaliacoes`: `filhos.tarefas`. `acompanhamentos`: `filhos.pedagogico`.
- `atividades`, `presencas`: `filhos.atividades`. `logistica`, `autorizados_buscar`: `filhos.transporte`.
- `materiais`: `filhos.materiais`. `custos_filhos`, `material_valores`: `filhos.custos`.

## 4. Matriz de permissões (V ver, C criar, E editar, X excluir, A aprovar)
- **Administrador:** VCEXA em todas as ferramentas; auditoria somente V.
- **Gestor da casa:** VCEXA em todo `contas.*`, `prest.*` (inclusive atestado) e `filhos.*` (inclusive emergência). Nada em `adm.*`.
- **Cuidador(a):** V em `filhos.agenda`, `filhos.tarefas`, `filhos.atividades` e `filhos.transporte`, só dos filhos atribuídos. Sem valores e sem ficha de emergência (você pode liberar por pessoa; recomendo liberar a emergência).
- **Prestador(a):** V no próprio horário, registro, ocorrências, fechamento e recibos. C e E do próprio registro diário somente se você autorizar. Nunca A.
- **Consulta:** nenhuma ferramenta por padrão; somente V no que você marcar.

## 5. Plano das fases
Cada fase termina com testes, commit, relatório, roteiro de teste de até 10 minutos e endereço publicado.

- **Fase 1, Fundação:** projeto, proposta visual (para sua aprovação antes das telas), migrações, login, convites, TOTP, permissões, auditoria, CI e publicação.
  - Você: conta e repositório no GitHub, `gh auth refresh -s workflow`, conta no Supabase com um projeto em São Paulo e um aplicativo autenticador no celular.
- **Fase 2, Contas:** painel (sem orçamento), a pagar, receitas, recorrentes, parcelamentos, contas e carteiras.
  - Você: suas categorias e regras de comprovante, digitadas na própria plataforma.
- **Fase 3, Prestadores:** `frequencia.js` com os 11 cenários primeiro; depois telas, fechamento, pagamentos e integração.
  - Você: período de apuração, feriados locais e o formato que o sistema de folha aceita.
- **Fase 4, Filhos:** módulo completo e custos ligados a Contas.
  - Você: etapa escolar de cada filho e forma de acompanhamento (sem enviar dados aqui).
- **Fase 5, Complementos:** cartões, orçamento, importação OFX/CSV, relatórios, painel inicial e alertas.
  - Você: um extrato de exemplo **fictício ou anonimizado** do seu banco.
- **Fase 6, Conclusão:** segurança, desempenho, acessibilidade, backup e restauração testados, manual.
  - Você: onde guardar os backups e um teste de restauração acompanhado.

Fontes consultadas hoje: [preços do Supabase](https://supabase.com/pricing), [chaves de API](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys.md), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [planos do GitHub](https://docs.github.com/en/get-started/learning-about-github/githubs-plans).
