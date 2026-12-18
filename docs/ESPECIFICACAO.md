# Especificação

```text
1. Seu papel e a forma de trabalhar

Você é o desenvolvedor responsável por construir, do zero até a publicação, uma plataforma web privada para a gestão da minha casa. Trabalhe em português do Brasil: interface, mensagens, documentação, nomes de tabelas e commits.

Regras de condução:

Trabalhe por fases (seção 11). Ao fim de cada fase, rode os testes, faça o commit, mostre o que foi entregue
Na Fase 0, não escreva código da aplicação. Leia tudo, verifique o ambiente, aponte contradições e apresente o plano.
Se algo for ambíguo e a escolha for fácil de desfazer, decida, registre em docs/DECISOES.md e siga. Pergunte apenas quando a escolha envolver custo, segurança ou perda de dados.
Esta plataforma não processa folha de pagamento. Não acrescente alíquotas, cálculos trabalhistas ou tributários, mesmo que pareçam úteis. Veja o limite na seção 6.1.
Consulte a documentação atual do Supabase e do GitHub antes de configurar chaves, permissões, autenticação e publicação. Não confie na memória para esses pontos.
Não declare nada como pronto sem ter executado e verificado. Se um teste falhar, mostre a falha.
Peça minha confirmação antes de qualquer ação destrutiva no banco ou no repositório.
2. Objetivo

Uma plataforma com login, usada no celular e no computador, com três módulos de negócio e um de administração:

Contas da casa: controle financeiro completo.
Prestadores de serviço: frequência de quem trabalha na casa (faltas, atestados, atrasos e horas extras) e registro dos pagamentos, separados em salário, vale-transporte, INSS, FGTS e outros. O cálculo da folha é feito em outro sistema.
Filhos: atividades escolares e extracurriculares.
Administração: usuários, níveis de acesso, configurações e auditoria.

O administrador define, pessoa por pessoa, quais módulos e quais ferramentas cada usuário acessa e o que pode fazer em cada uma.

3. Arquitetura

Front-end

HTML, CSS e JavaScript (módulos ES), sem framework. Use Vite para empacotar e Vitest para testar.
Biblioteca @supabase/supabase-js instalada via npm, com versão fixada.
Navegação por hash (#/contas/pagar), para funcionar no GitHub Pages sem erro 404.
Configure o base do Vite conforme o endereço de publicação.
PWA instalável. O service worker guarda apenas arquivos estáticos, nunca respostas do Supabase nem documentos.

Back-end (Supabase)

Postgres, Auth, Storage e Edge Functions.
Todo o esquema em migrações versionadas (supabase/migrations). Nada criado manualmente pelo painel.
Operações que alteram várias tabelas (fechar a frequência do mês, pagar fatura, transferir entre contas) em funções do banco, dentro de uma única transação.

GitHub

Branch main protegida e trabalho em branches por fase.
GitHub Actions: lint, testes e build em todo push; publicação a partir da main.
O repositório deve ser tratado como público: só código e dados fictícios. Nunca inclua nomes reais, CPF, valores, documentos, dumps ou backups, nem em logs ou artefatos do Actions.
.gitignore cobrindo .env*, e verificação de segredos no CI.

Estrutura sugerida

/src
  /nucleo        cliente Supabase, sessão, rotas, permissões, formatação
  /componentes   tabela, formulário, modal, calendário, anexos, avisos
  /modulos       contas, prestadores, filhos, administracao
  /calculos      frequencia.js, parcelas.js, recorrencia.js (funções puras e testadas)
  /estilos
/supabase
  /migrations  /functions  /tests  seed.sql (dados fictícios)
/docs          DECISOES.md  MANUAL.md  RESTAURACAO.md
CLAUDE.md
4. Autenticação, níveis de acesso e segurança
4.1 Autenticação
Login por e-mail e senha. Cadastro público desativado: só entra quem o administrador convidar.
Verificação em duas etapas (TOTP) obrigatória para administradores e opcional para os demais. A exigência deve valer também no banco (nível aal2 nas políticas das ferramentas administrativas), não só na tela.
Encerramento de sessão por inatividade, com tempo configurável.
Usuário desativado perde o acesso aos dados imediatamente, mesmo com sessão aberta.

Convite sem depender de e-mail. O envio padrão de e-mails do Supabase é limitado. Portanto:

Uma Edge Function, acessível só a administradores, cria o usuário e gera um link de ativação para eu enviar por WhatsApp.
O link abre uma página da plataforma com o botão "Ativar meu acesso". O token só é validado após o clique, para que a pré-visualização do WhatsApp não o consuma.
Use o mesmo mecanismo para redefinir senha.

Primeiro administrador: criado por um procedimento único e documentado, que deixa de funcionar depois de existir um administrador. O sistema nunca pode ficar sem ao menos um administrador ativo.

4.2 Modelo de permissões
Módulos contêm ferramentas (ex.: módulo Contas → ferramentas Contas a pagar, Cartões, Orçamento, Relatórios).
Para cada usuário e ferramenta, o administrador marca as ações: ver, criar, editar, excluir, aprovar.
Módulos e ferramentas ficam cadastrados em tabela, para que novos módulos sejam acrescentados depois sem refazer o controle de acesso.
Sem permissão explícita, o acesso é negado.

Perfis-modelo, que preenchem as permissões e podem ser ajustados por pessoa:

Perfil    Acesso inicial
Administrador    Tudo, inclusive usuários e configurações
Gestor da casa    Os três módulos, sem administração
Cuidador(a)    Apenas agenda e rotina dos filhos autorizados, sem valores
Prestador(a)    Apenas a própria frequência e os próprios recibos. Pode registrar o próprio horário, se autorizado
Consulta    Somente leitura nas ferramentas liberadas

Escopo por registro, além da permissão por ferramenta:

Prestador vê somente os registros vinculados a ele.
Cuidador vê somente os filhos que lhe foram atribuídos.
4.3 Segurança no banco (obrigatória)
RLS ativado em todas as tabelas. Ocultar um botão não é controle de acesso: toda regra deve valer no banco.
GRANT explícito por tabela e por papel, apenas do necessário, e nenhum acesso para o papel anônimo.
Políticas baseadas em uma função única, como privado.tem_permissao(ferramenta, acao), em esquema não exposto na API, com security definer e search_path fixo. Políticas separadas para leitura, inclusão, alteração e exclusão, com with check nas gravações.
Views com security_invoker = true.
Nenhum usuário pode alterar as próprias permissões, o próprio perfil ou o próprio status.
Use as chaves atuais do Supabase: publishable no navegador e secret somente em Edge Functions. Não use as chaves legadas anon e service_role.
Arquivos em buckets privados, com as mesmas permissões da ferramenta e links assinados de curta duração. Limite tipo (PDF, JPG, PNG, WEBP) e tamanho.
Trate todo texto digitado como não confiável: use textContent, nunca innerHTML com dados do usuário. Configure uma Content Security Policy.
Auditoria: quem, quando, o quê, valor anterior e novo, para contas, pagamentos, frequência, permissões e configurações. Registro somente de inclusão, sem edição nem exclusão pela aplicação.
Exclusão lógica para registros financeiros e de frequência.
4.4 Proteção de dados
Dados de crianças e de trabalhadores são sensíveis para esta casa: colete o mínimo e não use serviços externos de análise ou rastreamento.
CPF, chave Pix e dados bancários aparecem mascarados e só são revelados por quem tem permissão de edição.
Não armazene senhas de banco, do gov.br ou de portais escolares, nem número completo ou código de segurança de cartão.
5. Módulo Contas da casa
5.1 Ferramentas
Painel: saldo por conta, a vencer em 7 e 30 dias, vencidas, gasto do mês por categoria, comparação com o orçamento e projeção de saldo.
Contas a pagar: descrição, favorecido, categoria, valor, competência, vencimento, forma de pagamento, linha digitável ou Pix copia e cola, responsável, anexos (boleto e comprovante), observações.
Receitas: salários, reembolsos e outras entradas.
Recorrentes: água, energia, internet, condomínio, escola. Geram os lançamentos futuros, com valor fixo ou estimado, e permitem alterar "só este" ou "este e os próximos".
Parcelamentos: geração das parcelas, com a diferença de centavos ajustada na última.
Contas e carteiras: contas bancárias, dinheiro e transferências entre elas.
Cartões de crédito: cartões (apenas os 4 últimos dígitos), datas de fechamento e vencimento, compras, parcelas e faturas.
Orçamento: limite mensal por categoria, com aviso em 80% e 100%.
Importação de extrato (OFX e CSV): pré-visualização, sugestão de correspondência com lançamentos existentes e bloqueio de duplicidade.
Relatórios: por categoria, favorecido, período e responsável; fluxo de caixa; comparativo mensal e anual. Exportação em XLSX e PDF.
5.2 Regras
Situações: prevista, em aberto, paga, paga parcialmente, cancelada. "Vencida" é calculada pela data, não gravada.
Distinga competência (a que mês pertence) de caixa (quando foi pago). Os relatórios permitem escolher.
Pagamento com multa, juros ou desconto registrados separadamente do valor original.
Sem contagem em dobro: compra no cartão é despesa na data da compra; o pagamento da fatura é quitação, não nova despesa. Transferência entre contas não é receita nem despesa.
Comprovante pode ser exigido por categoria.
Vencimento em dia não útil: sinalizar e mostrar o dia útil seguinte, sem alterar a data original.
Valores em numeric(14,2) no banco e em centavos inteiros no JavaScript. Nunca use ponto flutuante para dinheiro.
6. Módulo Prestadores de serviço
6.1 Finalidade e limite

A folha de pagamento é processada em outro sistema. Este módulo faz duas coisas:

Controla a frequência: faltas, atestados, atrasos e horas extras, em dias e horas.
Registra os pagamentos, com os valores já apurados no sistema de folha, separados por tipo de gasto.

Não implemente cálculo de salário, INSS, FGTS, IRRF, vale-transporte, férias, 13º, rescisão ou valor de hora extra. Não crie tabelas de alíquotas nem converta horas em dinheiro. Se algum ponto parecer exigir isso, pergunte antes.

6.2 Ferramentas
Cadastro: nome, função, forma de contratação (mensalista, diarista, autônomo, empresa), início e fim, contatos, chave Pix, documentos anexados.
Horário previsto: dias da semana, entrada, intervalo e saída, com data de início de vigência. Alterar o horário não muda os meses anteriores.
Registro diário: entrada, intervalo e saída realizados. Deve permitir confirmar "dia normal" com um toque e lançar só as exceções.
Ocorrências:
Ocorrência    O que registrar
Falta    Data, dia inteiro ou horas, justificada ou não, motivo
Atestado    Data inicial e final, quantidade de dias ou horas, data de entrega, anexo
Atraso    Data, minutos, observação
Saída antecipada    Data, minutos, observação
Hora extra    Data, quantidade, se em dia de trabalho, folga ou feriado, motivo, quem autorizou
Férias, licença, folga, feriado    Período e observação
Calendário de frequência: visão mensal por pessoa, com cada ocorrência identificada por cor e texto.
Fechamento mensal da frequência: resumo para envio ao sistema de folha.
Pagamentos: registro dos valores apurados na folha, por tipo de gasto.
Diárias e serviços avulsos: data, serviço, valor, pagamento e recibo.
Relatórios: frequência e gastos por pessoa, mês e ano, com exportação em XLSX e PDF.
6.3 Regras da frequência
Atraso, saída antecipada e hora extra são sugeridos pela diferença entre o horário previsto e o realizado, e só valem depois de confirmados por quem tem permissão.
Registre a diferença real em minutos. Não aplique tolerância, arredondamento nem compensação automática entre atraso e hora extra: isso é tratado no sistema de folha.
Guarde durações em minutos inteiros e exiba em hh:mm.
Aceite jornada que atravessa a meia-noite, contada no dia em que começou.
Impeça ocorrências incompatíveis no mesmo horário, como falta e atestado para o mesmo dia inteiro. Para substituir uma falta por atestado entregue depois, ofereça a ação "converter em atestado", mantendo o histórico.
O atestado pode conter informação de saúde: anexo e motivo têm permissão própria. Não crie campo para CID ou diagnóstico.
6.4 Fechamento mensal

aberto → conferido → enviado à folha

Período de apuração configurável (mês civil ou, por exemplo, do dia 21 ao dia 20).
O resumo traz, por pessoa: dias previstos, dias trabalhados, faltas justificadas e não justificadas, dias e horas de atestado, total de atrasos, total de saídas antecipadas, horas extras separadas por dia de trabalho, folga e feriado, e férias ou licenças, seguido da lista detalhada por data.
Antes de conferir, liste dias sem registro e ocorrências não confirmadas.
Exporte em XLSX, CSV e PDF, este com campo de assinatura.
Depois de enviado, o período fica bloqueado. A reabertura exige a permissão aprovar e motivo, e gera nova versão do resumo, com indicação do que mudou.
6.5 Registro dos pagamentos

Os valores são digitados, conforme os documentos emitidos pelo sistema de folha, com o recibo ou a guia em anexo. Cada pagamento é distribuído entre os tipos de gasto:

Tipo de gasto    Exemplos
Salário    Salário líquido, adiantamento
Vale-transporte    Valor entregue ou recarga
INSS    Parcela de INSS contida na guia
FGTS    Parcela de FGTS contida na guia
Férias e 13º    Valores pagos a esse título
Outros encargos e benefícios    Imposto retido, seguro, alimentação, uniforme
Diárias e serviços    Pagamentos avulsos
A lista de tipos é editável pelo administrador.
A soma da distribuição deve ser igual ao valor pago. Exemplo: uma guia única de R$ 555,69 é um só pagamento, distribuído em INSS R$ 331,69 e FGTS R$ 224,00.
Cada pagamento registrado gera uma única conta no módulo Contas, com vencimento informado pelo usuário. A baixa em um módulo aparece no outro.
Permita copiar os pagamentos do mês anterior como rascunho, para alterar apenas o que mudou.
O relatório mostra o total gasto por pessoa e por tipo, mês a mês, com evolução anual.
7. Módulo Filhos
7.1 Ferramentas
Perfil do filho: nome, data de nascimento, escola, turma, turno, responsáveis. Ficha de emergência (contatos, alergias, plano de saúde) com permissão própria, separada do restante.
Agenda unificada: visões de dia, semana e mês, com cor por filho e filtro por tipo. Inclui aulas, provas, tarefas, reuniões, eventos, atividades extracurriculares e recessos.
Escola: ano letivo, grade horária, professores, calendário, comunicados e autorizações a assinar, com prazo.
Tarefas e avaliações: disciplina, descrição, entrega, situação, anexos. Provas com conteúdo e plano de estudo.
Acompanhamento pedagógico: por nota ou por parecer descritivo, conforme a etapa. Deve servir da educação infantil ao ensino médio, sem exigir notas das crianças pequenas.
Atividades extracurriculares: modalidade, local, professor, dias e horários, vigência, material, presença, apresentações ou competições.
Transporte e logística: quem leva e quem busca em cada compromisso, com pessoas autorizadas a buscar.
Materiais e uniformes: lista por ano letivo, comprado ou pendente, valor.
Custos por filho: matrícula, mensalidades, material, atividades, transporte e eventos.
7.2 Regras
Compromissos recorrentes com exceções: cancelar ou mudar uma única data sem alterar a série. Recessos suspendem as aulas automaticamente.
Alerta de conflito quando o mesmo filho tiver dois compromissos no mesmo horário ou o mesmo responsável precisar estar em dois lugares.
Valores lançados aqui geram a conta no módulo Contas, vinculada ao filho e sem duplicidade.
Quem não tem permissão financeira vê a agenda sem nenhum valor. Isso deve ser garantido no banco: mantenha os valores em tabela separada.
8. Painel inicial e alertas
Tela inicial montada conforme as permissões: cada pessoa vê apenas o que pode acessar.
Blocos: o que vence hoje e na semana, agenda dos filhos do dia, pendências de frequência e avisos.
Central de alertas dentro da plataforma: contas a vencer, pagamentos de prestadores, dias sem registro de frequência, fechamento mensal pendente, atestado não anexado, provas e entregas, autorizações escolares e documentos vencendo.
Antecedência configurável por tipo de alerta e por usuário.
E-mail, WhatsApp e notificações push ficam para versão futura. Deixe a estrutura preparada, sem implementar.
9. Interface
Celular em primeiro lugar: lançar uma conta paga, com foto do comprovante, deve levar menos de 30 segundos.
Navegação inferior no celular e lateral no computador.
Visual sereno e doméstico, com boa hierarquia. Evite aparência genérica de painel administrativo. Apresente a proposta visual (cores, tipografia e duas telas) na Fase 1 para minha aprovação.
Tema claro e escuro.
Formatos brasileiros: R$ 1.234,56, dd/mm/aaaa, fuso America/Sao_Paulo. Datas de vencimento são do tipo date, sem conversão de fuso.
Acessibilidade: contraste AA, navegação por teclado, rótulos em todos os campos, alvos de toque de ao menos 44 px.
Toda tela deve ter estados de carregamento, vazio, erro e sem permissão. Mensagens de erro dizem o que aconteceu e o que fazer.
Confirmação antes de excluir, com opção de desfazer quando possível.
10. Testes e critérios de aceite
10.1 Frequência (Vitest)

Horário previsto: 08:00 às 17:00, com 1 hora de intervalo.

Situação    Resultado esperado
Entrada 08:00, saída 17:00    Dia normal, sem ocorrência
Entrada 08:12, saída 17:00    Atraso de 00:12
Entrada 08:00, saída 18:30    Hora extra de 01:30
Entrada 08:12, saída 17:30    Atraso de 00:12 e hora extra de 00:30, sem compensação
Entrada 08:00, saída 16:20    Saída antecipada de 00:40
4 horas trabalhadas em dia de folga    Hora extra de 04:00, classificada como folga
Atestado de 10 a 12 do mês, todos dias previstos    3 dias de atestado e nenhuma falta
Falta e atestado para o mesmo dia inteiro    Bloqueado, com oferta de conversão
Jornada prevista e realizada das 19:00 às 07:00    Contada no dia de início, sem falta no dia seguinte
Horário previsto alterado no dia 15    Dias 1 a 14 usam o horário antigo
Ocorrência em período já enviado à folha    Bloqueada até a reabertura
10.2 Segurança (testes automatizados no banco)

Com um usuário de teste para cada perfil, comprove que:

visitante sem login não lê nem grava nada;
prestador não vê dados de outro prestador;
quem vê a frequência sem a permissão específica não abre o anexo nem o motivo do atestado;
cuidador não vê valores nem filhos não atribuídos, mesmo consultando a API diretamente;
usuário comum não altera as próprias permissões;
usuário desativado perde o acesso na hora;
arquivos privados não abrem sem permissão;
nenhuma tabela está sem RLS (teste que falha se surgir alguma).

Se não houver Docker para o ambiente local do Supabase, avise e proponha um projeto separado de desenvolvimento. Nunca rode testes com meus dados reais.

10.3 Integração
Registrar ou editar um pagamento de prestador não duplica a conta gerada.
A distribuição por tipo de gasto soma exatamente o valor pago.
Pagar a fatura não duplica despesas.
Baixa no módulo Contas reflete nos pagamentos de prestadores e nos custos dos filhos.
Parcelas somam exatamente o valor original.
11. Fases de entrega
Fase    Entrega
0. Planejamento    Verificação do ambiente (Node, Git, GitHub CLI, Supabase CLI, Docker), dúvidas, modelo de dados em diagrama, matriz de permissões, CLAUDE.md, plano
1. Fundação    Projeto, proposta visual, migrações base, login, convites, duas etapas, permissões, auditoria, CI e publicação de uma página inicial
2. Contas    Ferramentas 1 a 6 do módulo Contas
3. Prestadores    Cadastro, horário previsto, registro diário, ocorrências, calendário, fechamento mensal, pagamentos, diárias e integração com Contas
4. Filhos    Módulo completo e integração com Contas
5. Complementos    Cartões, orçamento, importação de extrato, relatórios, painel inicial e alertas
6. Conclusão    Revisão de segurança, desempenho, acessibilidade, backup e restauração testados, manual

Ao fim de cada fase, entregue: o que foi feito, o que ficou pendente, resultado dos testes, roteiro para eu testar em até 10 minutos e o endereço publicado.

12. Backup e operação
Ferramenta do administrador para exportar todos os dados (JSON e XLSX) e os anexos, com lembrete mensal. Os arquivos são baixados no meu computador e nunca vão para o GitHub.
Procedimento de restauração escrito e testado em docs/RESTAURACAO.md.
Verifique e me informe os limites atuais do plano do Supabase em uso: pausa por inatividade, backup automático, armazenamento. Proponha solução se algum afetar o uso da plataforma.
docs/MANUAL.md em linguagem simples, para quem não é técnico.
13. Documentação de referência
Chaves de API do Supabase: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys.md
Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
14. Comece agora

Execute somente a Fase 0. Leia este documento inteiro, verifique o ambiente e me apresente, nesta ordem:

Dúvidas que realmente impedem o início, no máximo cinco.
Contradições ou riscos encontrados nesta especificação.
Modelo de dados, com tabelas, relacionamentos e permissão exigida em cada uma.
Matriz de permissões por perfil.
Plano das fases, com o que eu preciso providenciar em cada uma.

Depois, pare e aguarde minha aprovação.
```
