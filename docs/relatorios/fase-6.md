# Fase 6: conclusão

**Entregue:** backup em ZIP, ensaio de restauração local, app instalável, manual, verificação de sessão vencida em tela parada, teste de que o anônimo não executa funções, auditoria de dependências sem vulnerabilidades.

**Pendente:**
- GitHub Actions: o arquivo está em `docs/ci/ci.yml`; falta a permissão `workflow`. Enquanto isso não há verificação automática de segredos.
- Ensaio de restauração na nuvem.
- Acessibilidade: rótulos, alvos de 44 px e temas conferidos; não houve auditoria com leitor de tela nem medição formal de contraste.
- Desempenho: as telas leem tabelas inteiras (limite de 1.000 linhas por consulta). Com mais de mil lançamentos, o Painel e os Relatórios precisam filtrar por período no banco.
- XLSX no relatório de fechamento (lá há CSV e PDF).

## Limites do plano gratuito do Supabase (consultados no planejamento)
Pausa após 1 semana sem atividade; sem backup automático; banco 500 MB; arquivos 1 GB; tráfego 5 GB.

## Roteiro de 10 minutos
1. Admin → Backup: baixe o ZIP e abra o `dados.xlsx`.
2. No celular, use "Adicionar à tela inicial".
3. Percorra o `MANUAL.md`.
