# Fase 1: fundação

**Entregue:** login, convites e nova senha por link, duas etapas, permissões por ferramenta, auditoria, ajustes, banco e função publicados, página em https://gestaohl.github.io/gestao-do-lar/.

**Testes (ambiente local):** 34 no banco, 11 de integração, 14 de unidade, lint e build; percurso completo pelas telas num navegador sem janela.
**Na nuvem:** acesso anônimo negado, cadastro público desativado, função recusa quem não está autenticado.

**Pendente:** GitHub Actions (falta a permissão `workflow`), proteção da `main`, PWA, primeiro administrador.

## Roteiro de 10 minutos
1. Crie o primeiro administrador (`docs/IMPLANTACAO.md`).
2. Entre, ative as duas etapas e saia; entre de novo com o código.
3. Em Usuários, convide uma pessoa fictícia com perfil Cuidador(a) e abra o link numa janela anônima.
4. Ative o acesso, crie a senha e confira que não há menu de administração.
5. Desative essa pessoa e atualize a janela dela.
6. Veja as ações em Auditoria.
