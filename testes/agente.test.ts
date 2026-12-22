import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { investigar, type Passo } from '../investigacao/agente.ts';
import { conectar, type Consultar } from '../investigacao/mcp.ts';
import { JANELA, ligarMcpFalso } from './apoio/mcp-falso.ts';
import { type Fala, seguirRoteiro } from './apoio/modelo-falso.ts';

const LAUDO = {
  explicacao: 'M3 mostra as quatro conexões presas, e L1 e R1 mostram a espera.',
  causa: 'conexoes_nao_devolvidas',
  metrica: 'M3',
  log: 'L1',
  rastro: 'R1',
  correcao: 'Devolver a conexão em um bloco finally.',
};
const LEITURA: Fala[] = [['ver_rotas'], ['ver_recursos'], ['ler_erros', { rota: '/corridas/:id/inscritos' }], ['listar_rastros'], ['abrir_rastro', { rastro: 'R1' }]];

describe('investigador com um MCP falso', { timeout: 60_000 }, () => {
  let mcp: Awaited<ReturnType<typeof ligarMcpFalso>>;
  let consultar: Consultar;
  let fechar: () => Promise<void>;

  before(async () => {
    mcp = await ligarMcpFalso();
    ({ consultar, fechar } = await conectar(mcp.url));
  }, { timeout: 60_000 });
  after(async () => {
    await fechar();
    mcp.fechar();
  });

  async function rodar(...falas: Fala[]) {
    const roteiro = seguirRoteiro(...falas);
    const passos: Passo[] = [];
    for await (const passo of investigar({ consultar, modelo: roteiro.modelo, janela: JANELA })) passos.push(passo);
    return { passos, ultimo: passos.at(-1)!, ...roteiro };
  }

  it('chega ao laudo com métrica, registro, rastro, arquivo e linha', async () => {
    const { passos, ultimo } = await rodar(...LEITURA, ['concluir', LAUDO]);
    assert.equal(passos.length, 6);
    assert.ok(ultimo.tipo === 'laudo');
    const { rota, arquivo, linha } = ultimo.laudo;
    assert.deepEqual([rota, arquivo, linha], ['/corridas/:id/inscritos', 'api/rotas/inscritos.ts', 8], 'vêm do rastro citado, e não do modelo');
    assert.deepEqual(ultimo.citadas.map(({ id, sinal }) => [id, sinal]), [['M3', 'metrica'], ['L1', 'log'], ['R1', 'rastro']]);
    assert.ok(passos.every((passo) => passo.tipo !== 'consulta' || passo.chamadas.every((chamada) => /^(query_|search_|get_)/.test(chamada))), 'só consultas de leitura');
  });

  it('conta os pedidos dentro da janela, mesmo com contador que nasce no meio dela', async () => {
    const { recebido } = await rodar(...LEITURA, ['concluir', LAUDO]);
    assert.match(recebido(2), /M1 \/corridas: 40 pedidos, nenhum com erro/);
    assert.match(recebido(2), /M2 \/corridas\/:id\/inscritos: 68 pedidos, 48 com erro 500/);
    assert.match(recebido(3), /M3 conexões com o banco em uso por \/corridas\/:id\/inscritos: 0 no começo, pico de 4, 4 no fim/);
  });

  it('recusa evidência inventada, explica o motivo e aceita o laudo corrigido', async () => {
    const { passos, recebido } = await rodar(...LEITURA, ['concluir', { ...LAUDO, log: 'L7' }], ['concluir', LAUDO]);
    const recusa = passos[5]!;
    assert.ok(recusa.tipo === 'recusa');
    assert.deepEqual(recusa.problemas, ['L7 não existe: nenhuma ferramenta devolveu essa evidência.']);
    assert.match(recebido(7), /Laudo recusado\. L7 não existe/);
    assert.equal(passos[6]!.tipo, 'laudo');
  });

  it('recusa arquivo inventado no texto do laudo', async () => {
    const { passos } = await rodar(...LEITURA, ['concluir', { ...LAUDO, correcao: 'Mudar api/rotas/inscritos.ts:99.' }]);
    assert.ok(passos[5]!.tipo === 'recusa');
    assert.deepEqual(passos[5]!.problemas, ['O texto cita api/rotas/inscritos.ts:99, que nenhuma evidência mostrou.']);
  });

  it('não repete consulta, e pedido errado do modelo volta como explicação', async () => {
    const antes = mcp.pedidos.length;
    const { recebido, passos } = await rodar(['ver_recursos'], ['ver_recursos'], ['abrir_rastro', { rastro: 'R9' }], ['ler_erros', { rota: '/nada' }], ['apagar_tudo'], 'acho que é o banco');
    assert.equal(mcp.pedidos.length - antes, 3, 'as três métricas de recursos, uma vez só');
    assert.match(recebido(3), /já fez esta consulta/);
    assert.match(recebido(4), /Não existe rastro R9/);
    assert.match(recebido(5), /Argumento inválido em ler_erros/);
    assert.match(recebido(6), /apagar_tudo não existe/);
    assert.match(recebido(7), /chame concluir/);
    assert.equal(passos.at(-1)!.tipo, 'desistencia');
  });

  it('aceita o laudo que o modelo escreve no texto, com a mesma conferência', async () => {
    const { passos } = await rodar(...LEITURA, `Pronto.\n\nconcluir(${JSON.stringify({ ...LAUDO, log: 'L7' }, null, 2)})`, `concluir(${JSON.stringify(LAUDO)})`);
    assert.deepEqual(passos.slice(5).map(({ tipo }) => tipo), ['recusa', 'laudo']);
  });

  it('para no teto de idas ao modelo', async () => {
    const { conversas, ultimo } = await rodar();
    assert.equal(conversas.length, 12);
    assert.ok(ultimo.tipo === 'desistencia');
  });

  it('erro do MCP interrompe a investigação em vez de virar resposta', async () => {
    await assert.rejects(consultar('get_tempo_trace', { trace_id: 'outro' }), /recusou a consulta/);
    await assert.rejects(conectar('http://127.0.0.1:1/mcp'), /npm run pilha/);
  });
});
