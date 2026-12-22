import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { setTimeout as dormir } from 'node:timers/promises';
import { type Janela, rodarCarga } from '../../carga/carga.ts';
import { provocar } from '../../investigacao/coletar.ts';
import { abrirRastro, acharRastros, lerErros, lerMetrica } from '../../investigacao/consultas.ts';
import { conectar, type Consultar } from '../../investigacao/mcp.ts';

// Precisa da pilha ligada com "npm run pilha". Leva perto de dois minutos.
const GRAFANA = 'http://127.0.0.1:4272';

describe('a pilha de verdade, com o esgotamento de conexões', { timeout: 300_000 }, () => {
  let consultar: Consultar;
  let fechar: () => Promise<void>;
  let janela: Janela;

  before(async () => {
    ({ consultar, fechar } = await conectar('http://127.0.0.1:4273/mcp'));
    janela = await provocar('conexoes', 'com-defeito', 7);
  }, { timeout: 200_000 });
  after(() => fechar?.());

  it('a métrica chega ao Prometheus e mostra quem segura o pool', async () => {
    const { dados } = await lerMetrica(consultar, janela, 'conexoes');
    const presa = dados.find(({ rota }) => rota === '/corridas/:id/inscritos')!;
    assert.equal(presa.pontos.at(-1)!.valor, 4);
  });

  it('o registro chega ao Loki com a pilha do erro, e o trace_id dele abre o rastro no Tempo', async () => {
    const { dados: erros } = await lerErros(consultar, janela, '/corridas/:id/inscritos');
    assert.equal(erros[0]!.lugar?.arquivo, 'api/rotas/inscritos.ts');
    const { dados: trechos } = await abrirRastro(consultar, erros[0]!.rastro);
    assert.ok(trechos.some(({ nome, comErro }) => nome === 'listar inscritos' && comErro));
  });

  it('a busca de rastros acha os pedidos que falharam até o fim da janela', async () => {
    const { dados } = await acharRastros(consultar, janela);
    const ultimo = Math.max(...dados.filter(({ comErro }) => comErro).map(({ inicio }) => inicio));
    assert.ok(Date.parse(janela.fim) - ultimo < 5000);
  });

  it('os alertas provisionados disparam', async () => {
    const resposta = await consultar('query_prometheus', { datasourceUid: 'prometheus', expr: 'count by (alertname) (ALERTS{alertstate="firing"})', queryType: 'range', startTime: janela.inicio, endTime: janela.fim, stepSeconds: 5 });
    for (const alerta of ['RespostasComErro', 'PoolDeConexoesCheio']) assert.match(resposta, new RegExp(alerta));
    const regras = await consultar('alerting_rules_read', { operation: 'list', datasource_uid: 'prometheus' });
    assert.equal(JSON.parse(regras).rules.length, 4);
  });

  it('o painel e as três fontes estão provisionados, com o elo entre elas', async () => {
    const painel = await pedir('/api/dashboards/uid/inscricoes');
    assert.equal(painel.dashboard.panels.length, 8);
    const fontes = JSON.parse(await consultar('list_datasources', {}));
    assert.deepEqual((fontes.datasources ?? fontes).map(({ uid }: { uid: string }) => uid).sort(), ['loki', 'prometheus', 'tempo']);
    const configuracao = readFileSync('pilha/grafana/fontes/fontes.yaml', 'utf8');
    for (const elo of ['exemplarTraceIdDestinations', 'derivedFields', 'tracesToLogsV2', 'tracesToMetrics']) assert.match(configuracao, new RegExp(elo));
  });

  it('o MCP só lê: nenhuma ferramenta de escrita é oferecida', async () => {
    await assert.rejects(consultar('update_dashboard', {}));
    const resposta = await fetch(`${GRAFANA}/api/dashboards/db`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"dashboard":{"title":"x"}}' });
    assert.ok(resposta.status === 401 || resposta.status === 403, `veio ${resposta.status}`);
  });

  it('toda consulta escrita nos prompts roda sem erro', async () => {
    const [inicio, fim] = [janela.inicio, new Date().toISOString()];
    for (const arquivo of readdirSync('prompts')) {
      const texto = readFileSync(`prompts/${arquivo}`, 'utf8');
      for (const [, linguagem, consulta] of texto.matchAll(/```(promql|logql|traceql)\n([^`]+)\n```/g)) {
        if (linguagem === 'promql') await consultar('query_prometheus', { datasourceUid: 'prometheus', expr: consulta, queryType: 'range', startTime: inicio, endTime: fim, stepSeconds: 15 });
        if (linguagem === 'logql') await consultar('query_loki_logs', { datasourceUid: 'loki', logql: consulta, startRfc3339: inicio, endRfc3339: fim, format: 'loki' });
        if (linguagem === 'traceql') await consultar('search_tempo_traces', { datasourceUid: 'tempo', query: consulta, start: inicio, end: fim });
      }
    }
  });

  it('a versão corrigida passa pela mesma carga sem nenhum erro 5xx', async () => {
    await dormir(1000);
    const { respostas } = await rodarCarga({ api: 'http://127.0.0.1:4274', fornecedor: 'http://127.0.0.1:4279', defeito: 'conexoes', versao: 'corrigida', semente: 7 });
    assert.deepEqual(Object.keys(respostas).filter((chave) => / 5\d\d$/.test(chave)), []);
  });
});

async function pedir(caminho: string) {
  const resposta = await fetch(GRAFANA + caminho);
  assert.equal(resposta.status, 200);
  return resposta.json() as Promise<{ dashboard: { panels: unknown[] } }>;
}
