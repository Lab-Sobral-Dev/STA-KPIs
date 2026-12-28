'use strict';

const VALIDADE_MS = 10 * 60 * 1000;

// Lista de tecnicos vinda do SAP. Havendo copia local, ela responde na hora e a
// atualizacao roda em segundo plano, para a tela nao esperar o SAP.
function createTecnicos({ hanaClient, queryBuilder, store, agora = Date.now }) {
  let consultadoEm = null;

  async function atualizar() {
    consultadoEm = agora();
    const linhas = await hanaClient.query(queryBuilder.buildTecnicosSql());
    // A API devolve [] em alguns erros; lista vazia nao substitui a copia local.
    if (!linhas.length) return;
    store.salvarTecnicos(linhas.map((l) => ({
      id: Number(l.DocEntry),
      nome: String(l.U_AGN_NOME).trim(),
      especialidade: String(l.U_AGN_ESPECIALIDADE ?? '').trim(),
    })));
  }

  async function listar() {
    const guardados = store.listarTecnicos();
    const vencida = consultadoEm === null || agora() - consultadoEm >= VALIDADE_MS;
    if (!guardados.length) {
      await atualizar();
      return store.listarTecnicos();
    }
    if (vencida) {
      atualizar().catch((err) => console.error(`[aviso] falha ao atualizar tecnicos do SAP: ${err.message}`));
    }
    return guardados;
  }

  return { listar };
}

module.exports = { createTecnicos };
