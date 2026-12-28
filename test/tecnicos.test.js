'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createMonitoramentoStore } = require('../src/server/monitoramento');
const { createTecnicos } = require('../src/server/tecnicos');

const LINHAS = [{ DocEntry: '1', U_AGN_NOME: 'COSME', U_AGN_ESPECIALIDADE: 'TEC. MANUTENÇÃO I' }];
const queryBuilder = { buildTecnicosSql: () => 'SELECT' };

function novoStore(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sta-tec-'));
  const store = createMonitoramentoStore({ dbPath: path.join(dir, 'm.db') });
  t.after(() => {
    store.fechar();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return store;
}

const registro = (tecnico) => ({ data: '2026-12-28', valores: { tecnico, entrada: '08:00', saida: '12:00' } });

test('lista os tecnicos do SAP e mantem a ultima lista quando o SAP falha', async (t) => {
  const store = novoStore(t);
  let resposta = async () => LINHAS;
  let agora = 0;
  const tecnicos = createTecnicos({
    hanaClient: { query: () => resposta() }, queryBuilder, store, agora: () => agora,
  });
  const esperado = [{ id: 1, nome: 'COSME', especialidade: 'TEC. MANUTENÇÃO I' }];
  assert.deepStrictEqual(await tecnicos.listar(), esperado);

  resposta = async () => { throw new Error('SAP fora'); };
  agora = 60 * 60 * 1000;
  assert.deepStrictEqual(await tecnicos.listar(), esperado);

  resposta = async () => [];
  agora *= 2;
  assert.deepStrictEqual(await tecnicos.listar(), esperado);
});

test('sem lista guardada, a falha do SAP e repassada', async (t) => {
  const tecnicos = createTecnicos({
    hanaClient: { query: async () => { throw new Error('SAP fora'); } }, queryBuilder, store: novoStore(t),
  });
  await assert.rejects(tecnicos.listar(), /SAP fora/);
});

test('o registro de horas exige um tecnico da lista e grava o nome', (t) => {
  const store = novoStore(t);
  store.salvarTecnicos([{ id: 1, nome: 'COSME', especialidade: '' }]);
  assert.throws(() => store.criar('horas', registro(undefined)), /Técnico/);
  assert.throws(() => store.criar('horas', registro(99)), /Técnico/);

  const { id } = store.criar('horas', registro(1));
  const [salvo] = store.listarMes('horas', '2026-12').registros;
  assert.strictEqual(salvo.valores.tecnico_nome, 'COSME');

  // Tecnico que saiu do SAP continua valido no lancamento que ja o tinha.
  store.salvarTecnicos([{ id: 2, nome: 'HELCIO', especialidade: '' }]);
  store.atualizar('horas', id, registro(1));
  assert.strictEqual(store.listarMes('horas', '2026-12').registros[0].valores.tecnico_nome, 'COSME');
  assert.throws(() => store.criar('horas', registro(1)), /Técnico/);
});
