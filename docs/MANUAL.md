# Manual

Endereço: https://gestaohl.github.io/gestao-do-lar/

## Entrar
- O acesso é só por convite. Abra o link recebido, toque em **Ativar meu acesso** e crie uma senha com 12 caracteres ou mais.
- Administradores usam um código de 6 dígitos de um aplicativo autenticador. Os demais podem ativar em **Sistema → Minha conta**.
- Esqueceu a senha? Peça um novo link ao administrador.
- Sem uso, a sessão se encerra sozinha (30 minutos, ajustável).

## Instalar no celular
Abra o endereço no navegador e escolha **Adicionar à tela inicial**.

## Menu
No computador o menu fica à esquerda; no celular, no botão **Menu**. Toque no nome de um grupo para abri-lo.
- **Cadastros:** prestadores, filhos, contas e categorias (dinheiro e transferências também) e usuários. Comece por aqui.
- **Financeiro, Equipe, Filhos:** o trabalho do dia a dia.
- **Relatórios** e **Sistema** (ajustes, auditoria, backup e sua conta).

## Início
Mostra os avisos (contas, provas, prazos da escola, dias sem registro) e a agenda do dia. Em **Antecedência dos avisos** você escolhe quantos dias antes quer ser avisado.

## Contas
- **A pagar** e **Receitas:** lance, abra o item e registre o pagamento, com foto do comprovante. Errou? Use **Estornar**.
- **Recorrentes:** gera os meses seguintes. Para mudar "este e os próximos", abra um deles.
- **Parcelas:** divide o total; a diferença de centavos fica na última.
- **Cartões:** compras e fatura. Pagar a fatura não lança despesa de novo.
- **Orçamento:** limite por categoria, com aviso em 80% e 100%.
- **Importar:** envie o extrato OFX ou CSV, confira a prévia e importe.
- **Relatórios:** por categoria, favorecido ou responsável; baixe em XLSX, CSV ou PDF.

## Equipe
1. **Cadastro:** a pessoa e o horário previsto.
2. **Frequência:** toque no dia e em **Dia normal**, ou lance os horários diferentes e registre o que o sistema sugerir.
3. **Fechamento:** confira, envie à folha (o período fica bloqueado) e imprima para assinatura.
4. **Pagamentos:** digite os valores apurados pela folha, separados por tipo. A conta aparece em Contas.

A plataforma não calcula salário nem tributos.

## Filhos
Cadastre em **Perfil**. A **Agenda** repete compromissos, permite mudar uma única data e avisa conflitos. Escola, tarefas, atividades, transporte, materiais, emergência e custos têm abas próprias.

## Administração
- **Usuários:** convidar, mudar perfil, desativar, marcar permissões e filhos atribuídos.
- **Auditoria:** quem mudou o quê.
- **Ajustes:** tempo de sessão, período de apuração, tipos de gasto e feriados.
- **Backup:** baixe todo mês e guarde fora deste computador também. Ver `RESTAURACAO.md`.

## Se algo der errado
- "Sem permissão": peça ao administrador.
- Plataforma não responde após dias parada: no plano gratuito o projeto pausa; reative no painel do Supabase.
- Perdeu o celular do autenticador: outro administrador não consegue redefinir pela tela. No SQL Editor do Supabase, apague o fator e cadastre de novo no próximo acesso: `delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'pessoa@exemplo.com');`
