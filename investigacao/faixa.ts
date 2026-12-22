import type { Janela } from '../carga/carga.ts';
import { acharRastros, contarRegistros, lerMetrica, type Rastro, type Serie } from './consultas.ts';
import type { Consultar } from './mcp.ts';

export interface Faixa {
  janela: { inicio: number; virada: number; fim: number };
  /** Cada medida é uma escolha da faixa de cima. `rota` é null quando a medida é do servidor inteiro. */
  medidas: { id: string; nome: string; unidade: string; series: { rota: string | null; pontos: { quando: number; valor: number }[] }[] }[];
  registros: { quando: number; normais: number; erros: number }[];
  rastros: Pick<Rastro, 'id' | 'raiz' | 'inicio' | 'duracaoMs' | 'comErro'>[];
  pedidos: { total: number; comErro: number };
}

/** Os três sinais da mesma janela, prontos para a tela. Sai das mesmas consultas que o investigador faz. */
export async function montarFaixa(consultar: Consultar, janela: Janela): Promise<Faixa> {
  const pedidos = (await lerMetrica(consultar, janela, 'pedidos')).dados;
  const inicio = Date.parse(janela.inicio);
  const comErro = pedidos.filter(({ status }) => Number(status) >= 500);
  const lida = async (metrica: Parameters<typeof lerMetrica>[2]) => (await lerMetrica(consultar, janela, metrica)).dados.map(semTrecho);
  return {
    janela: { inicio, virada: Date.parse(janela.virada), fim: Date.parse(janela.fim) },
    medidas: [
      { id: 'erros', nome: 'Erros acumulados por rota', unidade: 'erros', series: juntarPorRota(acumular(comErro, inicio)) },
      { id: 'duracao', nome: 'Duração por rota (95%)', unidade: 's', series: await lida('duracao') },
      { id: 'conexoes', nome: 'Conexões com o banco em uso por rota', unidade: 'conexões', series: await lida('conexoes') },
      { id: 'fila', nome: 'Pedidos na fila por uma conexão', unidade: 'pedidos', series: await lida('fila') },
      { id: 'laco', nome: 'Maior atraso do laço de eventos', unidade: 's', series: await lida('laco') },
    ],
    registros: await contarRegistros(consultar, janela),
    rastros: (await acharRastros(consultar, janela)).dados.map(({ id, raiz, inicio, duracaoMs, comErro }) => ({ id, raiz, inicio, duracaoMs, comErro })),
    pedidos: { total: crescimento(pedidos, inicio), comErro: crescimento(comErro, inicio) },
  };
}

/** Uma rota pode falhar com códigos diferentes. Na faixa, o que conta é a rota. */
function juntarPorRota(series: Faixa['medidas'][number]['series']) {
  return [...Map.groupBy(series, ({ rota }) => rota)].map(([rota, iguais]) => {
    const porInstante = Map.groupBy(iguais.flatMap(({ pontos }) => pontos), ({ quando }) => quando);
    return { rota, pontos: [...porInstante].sort(([a], [b]) => a - b).map(([quando, pontos]) => ({ quando, valor: pontos.reduce((total, { valor }) => total + valor, 0) })) };
  });
}

const semTrecho = ({ rota, pontos }: Serie) => ({ rota, pontos: pontos.map(({ quando, valor }) => ({ quando, valor })) });

/** Um contador só cresce desde que a API ligou. Aqui ele passa a contar do começo da janela. */
export const acumular = (series: Serie[], inicio: number) =>
  series.map(({ rota, pontos }) => ({ rota, pontos: pontos.map(({ quando, valor }) => ({ quando, valor: valor - antesDaJanela(pontos, inicio) })) }));

/** Quanto os contadores cresceram dentro da janela. */
export const crescimento = (series: Serie[], inicio: number): number =>
  series.reduce((total, { pontos }) => total + pontos.at(-1)!.valor - antesDaJanela(pontos, inicio), 0);

/** O valor com que o contador entrou na janela. Se ele nasceu no meio dela, começou do zero. */
function antesDaJanela(pontos: Serie['pontos'], inicio: number): number {
  const primeiro = pontos[0]!;
  return primeiro.quando <= inicio + 3000 ? primeiro.valor : 0;
}
