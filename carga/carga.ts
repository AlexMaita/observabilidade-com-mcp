import { setTimeout as dormir } from 'node:timers/promises';
import type { Defeito } from '../api/defeitos.ts';

export type Versao = 'com-defeito' | 'corrigida';

export interface Janela {
  inicio: string;
  /** Quando o defeito entra ou, na versão corrigida, quando o mesmo aperto começa. */
  virada: string;
  fim: string;
}

const TRANQUILO_S = 20;
const TOTAL_S = 75;
const ATRASO_DO_FORNECEDOR_MS = 5000;
/** O relógio do container já andou até 1 s fora do relógio do computador. Quando atrasa, sem folga, o recomeço entra na janela. */
const FOLGA_DO_RELOGIO_MS = 2000;

interface Opcoes {
  api: string;
  fornecedor: string;
  defeito: Defeito;
  versao: Versao;
  semente: number;
  avisar?: (texto: string) => void;
}

/**
 * Uma rajada por segundo, como na abertura das inscrições. Os primeiros 20 segundos são tranquilos,
 * e depois o defeito é ligado. A versão corrigida recebe o mesmo roteiro, com o defeito desligado.
 */
export async function rodarCarga({ api, fornecedor, defeito, versao, semente, avisar = () => {} }: Opcoes) {
  const sorteio = sortear(semente);
  const respostas: Record<string, number> = {};
  const pendentes: Promise<void>[] = [];
  const pedir = (rota: string, opcoes?: RequestInit) => {
    pendentes.push(
      dormir(Math.round(sorteio() * 12))
        .then(() => fetch(api + rota, opcoes))
        .then(async (resposta) => {
          await resposta.arrayBuffer();
          const chave = `${opcoes?.method ?? 'GET'} ${rota.replace(/\d+/, ':id')} ${resposta.status}`;
          respostas[chave] = (respostas[chave] ?? 0) + 1;
        }),
    );
  };
  const mandar = (metodo: string, caminho: string) => fetch(caminho, { method: metodo });

  await mandar('POST', `${api}/defeitos/${defeito}/recomecar`);
  await mandar('PUT', `${fornecedor}/atraso/20`);

  const inicio = Date.now();
  let virada = inicio;
  for (let segundo = 0; segundo < TOTAL_S; segundo++) {
    if (segundo === TRANQUILO_S) {
      virada = Date.now();
      if (versao === 'com-defeito') await mandar('POST', `${api}/defeitos/${defeito}/ligar`);
      // O fornecedor fica lento nas duas versões. A diferença é o que a API faz com isso.
      if (defeito === 'fornecedor') await mandar('PUT', `${fornecedor}/atraso/${ATRASO_DO_FORNECEDOR_MS}`);
    }
    if (segundo % 15 === 0) avisar(`${segundo} s de ${TOTAL_S}`);

    const pequena = 2 + (segundo % 2);
    pedir('/corridas');
    pedir('/corridas');
    pedir(`/corridas/${pequena}/inscritos`);
    pedir(`/corridas/${defeito === 'consultas' ? 1 : pequena}/largada`);
    if (segundo % (defeito === 'laco' ? 2 : 10) === 0) pedir(`/inscricoes/${1 + Math.floor(sorteio() * 1200)}/comprovante`);
    if (defeito === 'fornecedor' || segundo % 4 === 0) {
      const inscricao = { corrida_id: pequena, equipe_id: 1 + (segundo % 8), apelido: `Carga ${semente}-${segundo}`, segundos_por_km: 300 };
      pedir('/inscricoes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(inscricao) });
    }
    await dormir(inicio + (segundo + 1) * 1000 - Date.now());
  }
  await Promise.all(pendentes);
  const janela: Janela = { inicio: emTexto(inicio), virada: emTexto(virada), fim: emTexto(Date.now()) };

  // As chamadas presas no fornecedor ainda vão terminar. Só depois disso os rastros ficam completos.
  await dormir(defeito === 'fornecedor' ? ATRASO_DO_FORNECEDOR_MS + 500 : FOLGA_DO_RELOGIO_MS);
  await mandar('PUT', `${fornecedor}/atraso/20`);
  await mandar('POST', `${api}/defeitos/${defeito}/recomecar`);
  return { janela, respostas };
}

const emTexto = (ms: number) => new Date(ms).toISOString();

/** Sorteio com semente (mulberry32): a mesma semente faz a mesma carga. */
function sortear(semente: number): () => number {
  let estado = semente;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
