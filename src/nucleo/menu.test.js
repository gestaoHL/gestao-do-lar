import { describe, expect, it } from 'vitest';
import { localizar, menuDe } from './menu.js';

const nomes = (menu, grupo) => menu.find((g) => g.grupo === grupo)?.itens.map((i) => i.nome);

describe('menu lateral', () => {
  it('reúne os cadastros num grupo próprio para o administrador', () => {
    const menu = menuDe(() => true, true);
    expect(nomes(menu, 'Cadastros')).toEqual(['Prestadores', 'Filhos', 'Contas e categorias', 'Usuários']);
  });

  it('mostra só o que a pessoa pode ver, sem grupos vazios', () => {
    const menu = menuDe((f) => f === 'filhos.agenda', false);
    expect(menu.map((g) => g.grupo)).toEqual(['', 'Filhos', 'Sistema']);
    expect(nomes(menu, 'Sistema')).toEqual(['Minha conta']);
  });

  it('não repete o nome de nenhum item', () => {
    const todos = menuDe(() => true, true).flatMap((g) => g.itens.map((i) => i.nome));
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('indica o grupo e o item da tela atual, inclusive na rota do módulo', () => {
    const menu = menuDe(() => true, true);
    expect(localizar(menu, '/contas/pagar')).toMatchObject({ grupo: 'Financeiro', nome: 'A pagar' });
    expect(localizar(menu, '/contas')).toMatchObject({ rota: '/contas/painel' });
    expect(localizar(menu, '/equipe')).toMatchObject({ rota: '/equipe/frequencia' });
    expect(localizar(menu, '/')).toMatchObject({ nome: 'Início' });
  });
});
