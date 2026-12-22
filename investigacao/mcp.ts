import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Janela } from '../carga/carga.ts';

/** O único caminho até a telemetria. Ao vivo, gravando ou repetindo, quem usa não percebe a diferença. */
export type Consultar = (ferramenta: string, argumentos: Record<string, unknown>) => Promise<string>;

export interface Coleta {
  janela: Janela;
  respostas: Record<string, string>;
}

/** Nome da chamada em texto: é a chave da gravação e o que a tela mostra como consulta. */
export const chaveDe = (ferramenta: string, argumentos: Record<string, unknown>): string => `${ferramenta} ${JSON.stringify(argumentos)}`;

export async function conectar(url: string): Promise<{ consultar: Consultar; fechar: () => Promise<void> }> {
  const cliente = new Client({ name: 'investigador-passo-largo', version: '1.0.0' });
  try {
    await cliente.connect(new StreamableHTTPClientTransport(new URL(url)));
  } catch (erro) {
    throw new Error(`O MCP do Grafana não respondeu em ${url}. Ligue a pilha com "npm run pilha" e tente de novo.`, { cause: erro });
  }
  const consultar: Consultar = async (ferramenta, argumentos) => {
    const resposta = await cliente.callTool({ name: ferramenta, arguments: argumentos });
    const texto = (resposta.content as { type: string; text?: string }[]).map((parte) => parte.text ?? '').join('\n');
    if (resposta.isError) throw new Error(`${ferramenta} recusou a consulta: ${texto}`);
    return texto;
  };
  return { consultar, fechar: () => cliente.close() };
}

/** Guarda cada resposta crua do MCP, sem cortar nem arrumar. */
export function guardar(consultar: Consultar, coleta: Coleta): Consultar {
  return async (ferramenta, argumentos) => (coleta.respostas[chaveDe(ferramenta, argumentos)] ??= await consultar(ferramenta, argumentos));
}

export function repetir({ respostas }: Coleta): Consultar {
  return async (ferramenta, argumentos) => {
    const resposta = respostas[chaveDe(ferramenta, argumentos)];
    if (resposta === undefined) throw new Error('Esta consulta não foi gravada. Ligue a pilha para consultar ao vivo.');
    return resposta;
  };
}

export function lerColeta(arquivo: string): Coleta {
  if (!existsSync(arquivo)) throw new Error(`Falta a coleta ${arquivo}. Rode "npm run coletar" com a pilha ligada.`);
  return JSON.parse(readFileSync(arquivo, 'utf8'));
}

// Uma resposta por linha, para o arquivo abrir em qualquer editor e o diff mostrar o que mudou.
export function salvarColeta(arquivo: string, { janela, respostas }: Coleta): void {
  const linhas = Object.entries(respostas).map(([chave, resposta]) => `${JSON.stringify(chave)}: ${JSON.stringify(resposta)}`);
  writeFileSync(arquivo, `{"janela": ${JSON.stringify(janela)}, "respostas": {\n${linhas.join(',\n')}\n}}\n`);
}
