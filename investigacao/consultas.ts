import type { Janela } from '../carga/carga.ts';
import { chaveDe, type Consultar } from './mcp.ts';

// Tudo o que o investigador pergunta ao MCP do Grafana, e a leitura do que volta.

export const ROTAS = ['/corridas', '/corridas/:id/inscritos', '/corridas/:id/largada', '/inscricoes', '/inscricoes/:id/comprovante'] as const;
export type Rota = (typeof ROTAS)[number];

const PROMQL = {
  pedidos: 'sum by (http_route, http_response_status_code) (http_server_request_duration_seconds_count)',
  duracao: 'histogram_quantile(0.95, sum by (http_route, le) (rate(http_server_request_duration_seconds_bucket[9s])))',
  conexoes: 'sum by (http_route) (db_client_connection_count)',
  fila: 'max(db_client_connection_pending_requests)',
  laco: 'max(nodejs_eventloop_delay_max_seconds)',
};
export type Metrica = keyof typeof PROMQL;

const PASSO_S = 3;
const LENTO = '250ms';
export const ERROS_LIDOS = 10;

export interface Serie {
  rota: string | null;
  status: string | null;
  /** Instante em milissegundos, valor e o trecho literal da resposta de onde saíram. */
  pontos: { quando: number; valor: number; trecho: string }[];
}

export interface Erro {
  quando: number;
  rota: string;
  mensagem: string;
  rastro: string;
  lugar: Lugar | null;
  trecho: string;
}

export interface Lugar {
  arquivo: string;
  linha: number;
}

export interface Rastro {
  id: string;
  raiz: string;
  inicio: number;
  duracaoMs: number;
  comErro: boolean;
  /** O trecho do nosso código que o rastro mediu, quando a rota tem um. */
  codigo: (Lugar & { nome: string; duracaoMs: number }) | null;
}

export interface Trecho {
  nome: string;
  tipo: string;
  inicio: number;
  duracaoMs: number;
  comErro: boolean;
  /** Quanto do tempo ele gastou sozinho, sem contar os trechos que abriu. */
  proprioMs: number;
  lugar: Lugar | null;
  detalhe: string;
}

interface Lido<T> {
  chamada: string;
  dados: T;
}

export async function lerMetrica(consultar: Consultar, janela: Janela, metrica: Metrica): Promise<Lido<Serie[]>> {
  const [chamada, texto] = await chamar(consultar, 'query_prometheus', {
    datasourceUid: 'prometheus',
    expr: PROMQL[metrica],
    queryType: 'range',
    startTime: janela.inicio,
    endTime: janela.fim,
    stepSeconds: PASSO_S,
  });
  const { data } = JSON.parse(texto) as { data: { metric: Record<string, string>; values: [number, string][] }[] };
  const dados = data.map(({ metric, values }) => ({
    rota: metric.http_route ?? null,
    status: metric.http_response_status_code ?? null,
    pontos: values
      .map(([segundos, valor]) => ({ quando: segundos * 1000, valor: Number(valor), trecho: `[${segundos},"${valor}"]` }))
      .filter(({ valor }) => Number.isFinite(valor)),
  }));
  return { chamada, dados };
}

export async function lerErros(consultar: Consultar, janela: Janela, rota: Rota): Promise<Lido<Erro[]>> {
  const [chamada, texto] = await chamar(consultar, 'query_loki_logs', {
    datasourceUid: 'loki',
    logql: `{service_name="passo-largo-api"} | severity_text="error" | http_route="${rota}"`,
    startRfc3339: janela.inicio,
    endRfc3339: janela.fim,
    direction: 'forward',
    limit: ERROS_LIDOS,
  });
  const { data } = JSON.parse(texto) as { data: { timestamp: string; structuredMetadata: Record<string, string> }[] };
  const dados = (data ?? []).map(({ timestamp, structuredMetadata: campos }) => ({
    quando: Number(timestamp) / 1e6,
    rota,
    mensagem: campos.exception_message ?? 'sem mensagem',
    rastro: campos.trace_id ?? '',
    lugar: lugarNaPilha(campos.exception_stacktrace ?? ''),
    trecho: `"timestamp":"${timestamp}"`,
  }));
  return { chamada, dados };
}

/** Registros por intervalo de 3 segundos, normais e de erro. Só a tela usa. */
export async function contarRegistros(consultar: Consultar, janela: Janela): Promise<{ quando: number; normais: number; erros: number }[]> {
  const [, texto] = await chamar(consultar, 'query_loki_logs', {
    datasourceUid: 'loki',
    logql: `sum by (severity_text) (count_over_time({service_name="passo-largo-api"} [${PASSO_S}s]))`,
    startRfc3339: janela.inicio,
    endRfc3339: janela.fim,
    stepSeconds: PASSO_S,
    format: 'loki',
  });
  const { data } = JSON.parse(texto) as { data: { result: { metric: Record<string, string>; values: [number, string][] }[] } };
  const porInstante = new Map<number, { quando: number; normais: number; erros: number }>();
  for (const { metric, values } of data.result) {
    for (const [segundos, quantos] of values) {
      const ponto = porInstante.get(segundos) ?? { quando: segundos * 1000, normais: 0, erros: 0 };
      ponto[metric.severity_text === 'error' ? 'erros' : 'normais'] += Number(quantos);
      porInstante.set(segundos, ponto);
    }
  }
  return [...porInstante.values()].sort((a, b) => a.quando - b.quando);
}

export async function acharRastros(consultar: Consultar, janela: Janela): Promise<Lido<Rastro[]>> {
  const [chamada, texto] = await chamar(consultar, 'search_tempo_traces', {
    datasourceUid: 'tempo',
    query: `{ status = error || duration > ${LENTO} } | select(span:name, span.code.file.path, span.code.line.number)`,
    start: janela.inicio,
    end: janela.fim,
    limit: 250,
    spss: 3,
  });
  const { traces } = JSON.parse(texto) as { traces: TraceDoTempo[] };
  const dados = traces.map(({ traceID, rootTraceName, startTimeMs, durationMs, spanSets }) => {
    const spans = spanSets.flatMap((conjunto) => conjunto.spans);
    const nosso = spans.find((span) => span.attributes?.['code.file.path']);
    return {
      id: traceID,
      raiz: rootTraceName,
      inicio: startTimeMs,
      duracaoMs: durationMs,
      comErro: spans.some((span) => span.attributes?.status === 'error'),
      codigo: nosso ? { nome: nosso.name, duracaoMs: Math.round(nosso.durationMs), ...lugarDoSpan(nosso.attributes)! } : null,
    };
  });
  return { chamada, dados };
}

export async function abrirRastro(consultar: Consultar, id: string): Promise<Lido<Trecho[]>> {
  const [chamada, texto] = await chamar(consultar, 'get_tempo_trace', { datasourceUid: 'tempo', trace_id: id });
  const { services } = JSON.parse(texto) as { services: { spans: SpanDoTempo[] }[] };
  const spans = services.flatMap((servico) => servico.spans);
  const filhos = Map.groupBy(spans, (span) => span.parentSpanId);
  const dados = spans.map((span) => ({
    nome: span.name,
    tipo: span.kind ?? 'internal',
    inicio: span.startTimeMs,
    duracaoMs: span.durationMs,
    comErro: span.status === 'error',
    proprioMs: Math.max(0, (filhos.get(span.spanId) ?? []).reduce((resto, filho) => resto - filho.durationMs, span.durationMs)),
    lugar: lugarDoSpan(span.attributes),
    detalhe: String(span.attributes?.['db.query.text'] ?? span.attributes?.['url.full'] ?? ''),
  }));
  return { chamada, dados };
}

interface SpanDoTempo {
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind?: string;
  startTimeMs: number;
  durationMs: number;
  status?: string;
  attributes?: Record<string, string | number>;
}

interface TraceDoTempo {
  traceID: string;
  rootTraceName: string;
  startTimeMs: number;
  durationMs: number;
  spanSets: { spans: SpanDoTempo[] }[];
}

async function chamar(consultar: Consultar, ferramenta: string, argumentos: Record<string, unknown>): Promise<[string, string]> {
  return [chaveDe(ferramenta, argumentos), await consultar(ferramenta, argumentos)];
}

/** A primeira linha da pilha que é código nosso. O invólucro de medição aparece em todas e não ajuda. */
function lugarNaPilha(pilha: string): Lugar | null {
  const achado = pilha.match(/(api\/(?!medir\.ts)[\w/-]+\.ts):(\d+)/);
  return achado ? { arquivo: achado[1]!, linha: Number(achado[2]) } : null;
}

function lugarDoSpan(atributos: SpanDoTempo['attributes']): Lugar | null {
  const arquivo = atributos?.['code.file.path'];
  return arquivo ? { arquivo: String(arquivo), linha: Number(atributos['code.line.number']) } : null;
}
