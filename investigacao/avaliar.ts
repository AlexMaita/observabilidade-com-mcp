import { DEFEITOS, type Defeito } from '../api/defeitos.ts';
import type { Versao } from '../carga/carga.ts';
import { investigar, type Passo } from './agente.ts';
import { corrigir, type Nota } from './casos.ts';
import { arquivoDaColeta, VERSOES } from './coletar.ts';
import type { Laudo } from './laudo.ts';
import { lerColeta, repetir } from './mcp.ts';
import { type Canal, criarModelo, lerGravacao, repetirModelo } from './modelo.ts';

export interface Resultado {
  defeito: Defeito;
  versao: Versao;
  laudo: Laudo | null;
  nota: Nota;
  passos: Passo[];
}

export const arquivoDoModelo = (rodada: string) => `dados/${rodada}/modelo.json`;

/** Refaz uma investigação sobre a telemetria gravada. Com o modelo gravado, o resultado é sempre o mesmo. */
async function refazer(rodada: string, defeito: Defeito, versao: Versao, nomeDoModelo: string, canal: Canal): Promise<Resultado> {
  const coleta = lerColeta(arquivoDaColeta(rodada, defeito, versao));
  const passos: Passo[] = [];
  for await (const passo of investigar({ consultar: repetir(coleta), modelo: criarModelo(nomeDoModelo, canal), janela: coleta.janela })) passos.push(passo);
  const fim = passos.at(-1)!;
  const laudo = fim.tipo === 'laudo' ? fim.laudo : null;
  return { defeito, versao, laudo, nota: corrigir(laudo, defeito, versao), passos };
}

export async function avaliar(rodada: string, canal?: Canal, nomeDoModelo = lerGravacao(arquivoDoModelo(rodada)).modelo): Promise<Resultado[]> {
  const usado = canal ?? repetirModelo(lerGravacao(arquivoDoModelo(rodada)));
  const resultados: Resultado[] = [];
  for (const versao of VERSOES) for (const defeito of DEFEITOS) resultados.push(await refazer(rodada, defeito, versao, nomeDoModelo, usado));
  return resultados;
}

export function emTexto({ defeito, versao, laudo, nota, passos }: Resultado): string {
  const recusas = passos.filter(({ tipo }) => tipo === 'recusa').length;
  const lugar = laudo?.arquivo ? ` em ${laudo.arquivo}:${laudo.linha}` : '';
  return `${nota.acertou ? 'certo ' : 'ERRADO'} ${defeito} ${versao}: ${laudo ? laudo.causa + lugar : 'sem laudo'} (${passos.length} passos, ${recusas} recusas)`;
}

// npm run avaliar -- [rodada]
if (import.meta.main) {
  const resultados = await avaliar(process.argv[2] ?? 'prova');
  for (const resultado of resultados) console.log(emTexto(resultado));
  console.log(`${resultados.filter(({ nota }) => nota.acertou).length} de ${resultados.length} certos`);
}
