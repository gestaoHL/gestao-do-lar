// Exporta todos os dados (JSON e XLSX) e os anexos num único ZIP, baixado no computador.
import { strToU8, zipSync } from 'fflate';
import { el, formulario } from '../componentes/dom.js';
import { salvar, xlsx } from '../componentes/planilha.js';
import { dados, supabase } from '../nucleo/supabase.js';

// Tabela e colunas de ordenação (para paginar sem repetir linhas).
export const TABELAS = {
  modulos: 'id', ferramentas: 'id', perfis: 'id', permissoes: 'usuario_id,ferramenta_id',
  perfil_modelo_permissoes: 'papel,ferramenta_id', configuracoes: 'chave', auditoria: 'id', categorias: 'id',
  contas_financeiras: 'id', recorrencias: 'id', parcelamentos: 'id', lancamentos: 'id', baixas: 'id', transferencias: 'id',
  anexos: 'id', feriados: 'data', prestadores: 'id', prestador_sensivel: 'prestador_id', horarios_previstos: 'id',
  registros_diarios: 'id', ocorrencias: 'id', atestado_detalhe: 'ocorrencia_id', fechamentos: 'id', fechamento_versoes: 'id',
  tipos_gasto: 'id', pagamentos: 'id', pagamento_itens: 'pagamento_id,tipo_gasto_id', filhos: 'id',
  filhos_atribuidos: 'usuario_id,filho_id', ficha_emergencia: 'id', compromissos: 'id', compromisso_excecoes: 'id',
  recessos: 'id', itens_escolares: 'id', tarefas: 'id', acompanhamentos: 'id', atividades: 'id', presencas: 'id',
  autorizados_buscar: 'id', materiais: 'id', custos_filhos: 'id', cartoes: 'id', orcamentos: 'id', extrato_itens: 'id',
  alerta_preferencias: 'usuario_id,tipo',
};

async function lerTudo(tabela, ordem) {
  const linhas = [];
  for (let de = 0; ; de += 1000) {
    let consulta = supabase.from(tabela).select().range(de, de + 999);
    for (const coluna of ordem.split(',')) consulta = consulta.order(coluna);
    const pagina = await dados(consulta);
    linhas.push(...pagina);
    if (pagina.length < 1000) return linhas;
  }
}

export async function gerarBackup(avisar) {
  const conteudo = {};
  for (const [tabela, ordem] of Object.entries(TABELAS)) {
    avisar(`Lendo ${tabela}…`);
    conteudo[tabela] = await lerTudo(tabela, ordem);
  }
  const arquivos = {
    'dados.json': strToU8(JSON.stringify(conteudo)),
  };
  const planilha = await xlsx(Object.entries(conteudo).map(([nome, linhas]) => ({
    nome,
    linhas: linhas.length ? [Object.keys(linhas[0]), ...linhas.map((l) => Object.values(l))] : [['(vazia)']],
  })));
  arquivos['dados.xlsx'] = new Uint8Array(await (await planilha.toBlob()).arrayBuffer());

  const anexos = [
    ...conteudo.anexos.map((a) => ['anexos', a.caminho]),
    ...conteudo.atestado_detalhe.filter((a) => a.anexo).map((a) => ['atestados', a.anexo]),
    ...conteudo.tarefas.filter((t) => t.anexo).map((t) => ['filhos', t.anexo]),
  ];
  const falhas = [];
  for (const [i, [bucket, caminho]] of anexos.entries()) {
    avisar(`Baixando anexo ${i + 1} de ${anexos.length}…`);
    const { data, error } = await supabase.storage.from(bucket).download(caminho);
    if (error) falhas.push(`${bucket}/${caminho}`);
    else arquivos[`arquivos/${bucket}/${caminho}`] = new Uint8Array(await data.arrayBuffer());
  }
  return { zip: new Blob([zipSync(arquivos)], { type: 'application/zip' }), falhas };
}

export function telaBackup() {
  const status = el('p', { role: 'status' });
  return [
    el('h1', {}, 'Backup'),
    el('p', {}, 'Baixa todos os dados e anexos. O arquivo contém informações sensíveis: guarde em local seguro e nunca envie ao GitHub.'),
    formulario('Baixar backup completo', async () => {
      const { zip, falhas } = await gerarBackup((t) => { status.textContent = t; });
      const agora = new Date().toISOString();
      salvar(zip, `backup-casa-${agora.slice(0, 10)}.zip`);
      if (falhas.length) {
        status.textContent = `Backup baixado, mas ${falhas.length} anexo(s) falharam: ${falhas.join(', ')}. Tente de novo.`;
        return;
      }
      await dados(supabase.from('configuracoes').update({ valor: agora }).eq('chave', 'ultimo_backup'));
      status.textContent = 'Backup baixado.';
    }),
    status,
  ];
}
