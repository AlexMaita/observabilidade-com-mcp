import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { McpServer, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Janela } from '../../carga/carga.ts';

const INICIO = Date.parse('2027-01-10T12:00:00.000Z');
export const JANELA: Janela = { inicio: emTexto(0), virada: emTexto(20), fim: emTexto(75) };
const RASTRO = 'aaaa0000bbbb1111cccc2222dddd3333';

const quando = (segundo: number) => INICIO / 1000 + segundo;
function emTexto(segundo: number) {
  return new Date(INICIO + segundo * 1000).toISOString();
}
const serie = (rotulos: Record<string, string>, pontos: Record<number, string>) => ({
  metric: rotulos,
  values: Object.entries(pontos).map(([segundo, valor]) => [quando(Number(segundo)), valor]),
});

/** Telemetria mínima de uma rota que prende conexões e derruba a vizinha. */
const PROMETHEUS: [string, object[]][] = [
  ['histogram_quantile', [serie({ http_route: '/corridas' }, { 3: '0.01', 45: '0.49' }), serie({ http_route: '/corridas/:id/inscritos' }, { 3: '0.02', 45: '0.49' })]],
  [
    'http_server_request_duration_seconds_count',
    [
      serie({ http_route: '/corridas', http_response_status_code: '200' }, { 0: '100', 72: '140' }),
      serie({ http_route: '/corridas/:id/inscritos', http_response_status_code: '200' }, { 0: '50', 72: '70' }),
      // O contador de erros nasce no meio da janela, já com 3.
      serie({ http_route: '/corridas/:id/inscritos', http_response_status_code: '500' }, { 27: '3', 72: '48' }),
    ],
  ],
  ['db_client_connection_count', [serie({ http_route: '/corridas/:id/inscritos' }, { 3: '0', 27: '4', 72: '4' })]],
  ['db_client_connection_pending_requests', [serie({}, { 3: '0', 45: '5', 72: '4' })]],
  ['nodejs_eventloop_delay_max_seconds', [serie({}, { 3: '0.011', 45: '0.02', 72: '0.012' })]],
];

const ERRO = {
  timestamp: String(BigInt(quando(28)) * 1_000_000_000n),
  line: 'pedido falhou',
  structuredMetadata: {
    exception_message: 'Timeout acquiring a connection',
    exception_stacktrace: 'KnexTimeoutError\n    at async file:///app/api/rotas/inscritos.ts:9:21\n    at async file:///app/api/medir.ts:22:14',
    trace_id: RASTRO,
  },
};
const CODIGO = { 'code.file.path': 'api/rotas/inscritos.ts', 'code.line.number': 8 };
const LISTAGEM = {
  traces: [
    {
      traceID: RASTRO,
      rootTraceName: 'GET /corridas/:id/inscritos',
      startTimeMs: quando(28) * 1000,
      durationMs: 402,
      spanSets: [{ spans: [{ name: 'listar inscritos', startTimeMs: quando(28) * 1000, durationMs: 401, attributes: { ...CODIGO, status: 'error' } }] }],
    },
  ],
};
const ABERTO = {
  traceId: RASTRO,
  services: [
    {
      spans: [
        { spanId: '1', name: 'GET /corridas/:id/inscritos', kind: 'server', startTimeMs: quando(28) * 1000, durationMs: 402, attributes: {} },
        { spanId: '2', name: 'listar inscritos', kind: 'internal', startTimeMs: quando(28) * 1000 + 1, durationMs: 401, status: 'error', attributes: CODIGO },
      ],
    },
  ],
};

/** Um servidor MCP de verdade, por HTTP, com as três consultas do MCP do Grafana e respostas fixas. */
export async function ligarMcpFalso() {
  const pedidos: string[] = [];
  const responder = (dados: object) => ({ content: [{ type: 'text' as const, text: JSON.stringify(dados) }] });

  function criar() {
    const mcp = new McpServer({ name: 'grafana-falso', version: '1.0.0' });
    mcp.registerTool('query_prometheus', { inputSchema: z.looseObject({ expr: z.string() }) }, async ({ expr }) => {
      pedidos.push(expr);
      return responder({ data: PROMETHEUS.find(([nome]) => expr.includes(nome))?.[1] ?? [] });
    });
    mcp.registerTool('query_loki_logs', { inputSchema: z.looseObject({ logql: z.string() }) }, async ({ logql }) => {
      pedidos.push(logql);
      return responder({ data: logql.includes('"/corridas/:id/inscritos"') ? [ERRO] : [] });
    });
    mcp.registerTool('search_tempo_traces', { inputSchema: z.looseObject({ query: z.string() }) }, async ({ query }) => {
      pedidos.push(query);
      return responder(LISTAGEM);
    });
    mcp.registerTool('get_tempo_trace', { inputSchema: z.looseObject({ trace_id: z.string() }) }, async ({ trace_id }) => {
      pedidos.push(trace_id);
      return trace_id === RASTRO ? responder(ABERTO) : { ...responder({ erro: 'rastro não encontrado' }), isError: true };
    });
    return mcp;
  }

  const servidor = createServer(async (pedido, resposta) => {
    const partes: Buffer[] = [];
    for await (const parte of pedido) partes.push(parte);
    const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await criar().connect(transporte);
    const saida = await transporte.handleRequest(
      new Request(`http://127.0.0.1${pedido.url}`, {
        method: pedido.method!,
        headers: pedido.headers as Record<string, string>,
        body: partes.length ? Buffer.concat(partes) : null,
      }),
    );
    resposta.writeHead(saida.status, Object.fromEntries(saida.headers)).end(Buffer.from(await saida.arrayBuffer()));
  });
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  return {
    url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/mcp`,
    pedidos,
    fechar: () => {
      servidor.closeAllConnections();
      servidor.close();
    },
  };
}
