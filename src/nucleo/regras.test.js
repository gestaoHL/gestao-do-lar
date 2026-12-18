import { describe, expect, it } from 'vitest';
import { dataHora, lerRota, montarLink, podeFazer, telaPara } from './regras.js';

describe('lerRota', () => {
  it('separa caminho e parâmetros do hash', () => {
    const r = lerRota('#/ativar?tipo=invite&t=abc');
    expect(r.caminho).toBe('/ativar');
    expect(r.parametros.get('t')).toBe('abc');
  });
  it('sem hash vai para o início', () => expect(lerRota('').caminho).toBe('/'));
});

describe('telaPara', () => {
  const perfil = { ativo: true, papel: 'gestor' };
  const aal = (atual, proximo = atual) => ({ currentLevel: atual, nextLevel: proximo });
  it.each([
    ['entrar', { sessao: null }],
    ['sem-acesso', { sessao: {}, perfil: null, aal: aal('aal1') }],
    ['desativado', { sessao: {}, perfil: { ...perfil, ativo: false }, aal: aal('aal1') }],
    ['confirmar-codigo', { sessao: {}, perfil, aal: aal('aal1', 'aal2') }],
    ['cadastrar-codigo', { sessao: {}, perfil: { ...perfil, papel: 'administrador' }, aal: aal('aal1') }],
    ['app', { sessao: {}, perfil, aal: aal('aal1') }],
    ['app', { sessao: {}, perfil: { ...perfil, papel: 'administrador' }, aal: aal('aal2') }],
  ])('mostra %s', (tela, situacao) => expect(telaPara(situacao)).toBe(tela));
});

describe('podeFazer', () => {
  const linhas = [{ ferramenta_id: 'contas.pagar', ver: true, criar: false }];
  it('nega sem permissão explícita', () => {
    expect(podeFazer({ papel: 'gestor' }, linhas, 'contas.pagar', 'criar')).toBe(false);
    expect(podeFazer({ papel: 'gestor' }, linhas, 'contas.receitas', 'ver')).toBe(false);
  });
  it('libera o que foi marcado', () =>
    expect(podeFazer({ papel: 'gestor' }, linhas, 'contas.pagar', 'ver')).toBe(true));
  it('administração é exclusiva do administrador', () => {
    const adm = [{ ferramenta_id: 'adm.usuarios', ver: true }];
    expect(podeFazer({ papel: 'gestor' }, adm, 'adm.usuarios', 'ver')).toBe(false);
    expect(podeFazer({ papel: 'administrador' }, [], 'adm.usuarios', 'ver')).toBe(true);
  });
});

describe('montarLink', () => {
  it('aponta para a tela de ativação, com o token só no hash', () =>
    expect(montarLink('https://exemplo.github.io/casa/', { token: 'a b', tipo: 'invite' }))
      .toBe('https://exemplo.github.io/casa/#/ativar?tipo=invite&t=a+b'));
});

describe('dataHora', () => {
  it('usa o formato brasileiro no fuso de São Paulo', () =>
    expect(dataHora('2026-01-01T02:30:00Z')).toBe('31/12/2025 23:30'));
});
