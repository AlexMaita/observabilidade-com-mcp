import { readFileSync, writeFileSync } from 'node:fs';
import type { Janela } from '../carga/carga.ts';
import { arquivoDaColeta } from '../investigacao/coletar.ts';
import { lerServico } from '../investigacao/configuracao.ts';
import { chaveDe, conectar, lerColeta } from '../investigacao/mcp.ts';
import { aoVivo } from '../investigacao/modelo.ts';

// O modelo local dá conta de escrever as consultas sozinho? Doze perguntas de leitura, com as ferramentas
// e os esquemas originais do MCP do Grafana. As respostas são gravadas com a pilha desligada, e as
// consultas que o modelo escreveu rodam depois, com a pilha ligada, sobre a mesma janela. Ela fica no
// arquivo do experimento, porque a telemetria gravada para a tela pode ser refeita.
//
//   node --env-file-if-exists=.env experimentos/cruas.ts perguntar
//   node experimentos/cruas.ts executar

const ARQUIVO = 'experimentos/cruas.json';
interface Alvo {
  janela: Janela;
  rastro: string;
}

/** Cada pergunta traz o que precisa aparecer na resposta para a consulta ter servido. */
const perguntasSobre = ({ rastro }: Alvo): [pergunta: string, esperado: RegExp][] => [
  ['Quantas conexões com o banco cada rota está usando?', /inscritos[\s\S]*"4"/],
  ['Quantas respostas 5xx por segundo cada rota devolve?', /"values?":[\s\S]*"0\.[0-9]*[1-9]/],
  ['Em quanto tempo terminam 95% dos pedidos de cada rota?', /inscritos[\s\S]*"values?":[\s\S]*"0\.\d+/],
  ['Qual foi o maior atraso do laço de eventos?', /"values?":[\s\S]*"0\.0\d+/],
  ['Mostre os registros de erro da rota /corridas/:id/inscritos.', /pedido falhou[\s\S]*inscritos/],
  ['Quantos registros de erro cada rota escreveu a cada minuto?', /inscritos[\s\S]*\[?\d{10}/],
  ['Ache os registros de erro cuja mensagem de exceção fala em Timeout.', /Timeout acquiring/],
  [`Ache os registros do rastro ${rastro}.`, new RegExp(`pedido[\\s\\S]*${rastro}|${rastro}[\\s\\S]*pedido`)],
  ['Ache os pedidos que falharam na rota /corridas/:id/inscritos.', /traceID[\s\S]*inscritos/],
  ['Ache os pedidos que demoraram mais de 1 segundo.', /traceID[\s\S]*comprovante/],
  ['Ache os rastros que passaram pelo arquivo api/rotas/inscritos.ts.', /traceID[\s\S]*inscritos/],
  ['Ache os rastros que chamaram o banco de dados.', /traceID/],
];

const instruir = ({ janela }: Alvo) => `Você responde perguntas sobre uma API lendo a telemetria pelo Grafana. Chame uma ferramenta com a consulta certa.
Janela: de ${janela.inicio} até ${janela.fim}.
Fontes (datasourceUid): prometheus, loki, tempo.
Métricas no Prometheus: http_server_request_duration_seconds (histograma, com _bucket, _count e _sum; rótulos http_route e http_response_status_code), db_client_connection_count (rótulo http_route), db_client_connection_pending_requests, nodejs_eventloop_delay_max_seconds.
Registros no Loki: rótulo service_name="passo-largo-api"; metadados severity_text, http_route, exception_message, trace_id.
Rastros no Tempo: resource.service.name="passo-largo-api"; atributos span.http.route, span.code.file.path, span.db.system.name.`;

interface Item {
  pergunta: string;
  chamada: { ferramenta: string; argumentos: Record<string, unknown> } | null;
  ms: number;
  entrada: number;
  serviu?: boolean;
  motivo?: string;
}

interface Experimento extends Alvo {
  modelo: string;
  gravadoEm: string;
  itens: Item[];
}
const salvar = (dados: Experimento) => writeFileSync(ARQUIVO, `${JSON.stringify(dados, null, 2)}\n`);

if (process.argv[2] === 'perguntar') {
  const servico = lerServico(process.env);
  if (!servico) throw new Error('Preencha LLM_BASE_URL e LLM_MODEL no .env.');
  const perguntar = aoVivo(servico);
  const ferramentas = JSON.parse(readFileSync('experimentos/ferramentas-do-mcp.json', 'utf8')) as { name: string; description: string; inputSchema: object }[];
  const { janela, respostas } = lerColeta(arquivoDaColeta('prova', 'conexoes', 'com-defeito'));
  const alvo = { janela, rastro: Object.values(respostas).join('').match(/"trace_id":"([0-9a-f]{32})"/)![1]! };
  const itens: Item[] = [];
  for (const [pergunta] of perguntasSobre(alvo)) {
    const { ms, corpo } = await perguntar(JSON.stringify({
      model: servico.modelo,
      messages: [{ role: 'system', content: instruir(alvo) }, { role: 'user', content: pergunta }],
      tools: ferramentas.map(({ name, description, inputSchema }) => ({ type: 'function', function: { name, description, parameters: inputSchema } })),
      temperature: 0,
      seed: 42,
      max_tokens: 500,
    }));
    const { choices, usage } = JSON.parse(corpo);
    const chamada = lerChamada(choices[0].message.tool_calls?.[0]?.function);
    itens.push({ pergunta, chamada, ms, entrada: usage.prompt_tokens });
    salvar({ ...alvo, modelo: servico.modelo, gravadoEm: new Date().toISOString().slice(0, 10), itens });
    console.log(pergunta, '\n ', chamada ? chaveDe(chamada.ferramenta, chamada.argumentos) : 'não chamou ferramenta');
  }
} else {
  const dados = JSON.parse(readFileSync(ARQUIVO, 'utf8')) as Experimento;
  const perguntas = perguntasSobre(dados);
  const { consultar, fechar } = await conectar('http://127.0.0.1:4273/mcp');
  for (const [i, item] of dados.itens.entries()) {
    const texto = item.chamada ? await consultar(item.chamada.ferramenta, item.chamada.argumentos).catch((erro: Error) => erro) : new Error('não chamou ferramenta');
    // A consulta volta repetida no exploreUrl e nas dicas. Só vale o que veio como dado.
    const dado = texto instanceof Error ? '' : texto.replace(/,?"(exploreUrl|hints)":[\s\S]*$/, '');
    item.serviu = perguntas[i]![1].test(dado);
    item.motivo = item.serviu ? undefined : texto instanceof Error ? texto.message.slice(0, 300) : `Rodou, mas não trouxe o que a pergunta pede: ${dado.slice(0, 150)}`;
    console.log(item.serviu ? 'serviu    ' : 'NÃO SERVIU', item.pergunta, item.motivo ?? '');
  }
  salvar(dados);
  console.log(`${dados.itens.filter(({ serviu }) => serviu).length} de ${dados.itens.length} consultas serviram`);
  await fechar();
}

function lerChamada(funcao?: { name: string; arguments: string }): Item['chamada'] {
  if (!funcao) return null;
  try {
    return { ferramenta: funcao.name, argumentos: JSON.parse(funcao.arguments) };
  } catch {
    return null; // Cortada no meio pelo limite de saída.
  }
}
