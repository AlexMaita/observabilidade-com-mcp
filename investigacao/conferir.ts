import type { Caderno, Evidencia, Sinal } from './caderno.ts';
import type { LaudoDoModelo } from './laudo.ts';

const NOMES: Record<Sinal, string> = { metrica: 'métrica', log: 'registro de erro', rastro: 'rastro' };

/**
 * Confere o laudo sem usar modelo: cada evidência citada precisa estar no caderno e, de novo, na resposta
 * crua do MCP. O rastro citado precisa apontar para o nosso código, e o laudo não pode contradizer as medidas.
 * Devolve o que impede o laudo de ser aceito, escrito para o modelo corrigir. Lista vazia é laudo aceito.
 */
export function conferir(laudo: LaudoDoModelo, caderno: Caderno, respostas: Record<string, string>): string[] {
  const problemas: string[] = [];
  const citadas: Evidencia[] = [];

  for (const sinal of ['metrica', 'log', 'rastro'] as const) {
    const id = laudo[sinal].trim();
    if (!id) continue;
    const evidencia = caderno.achar(id);
    if (!evidencia) problemas.push(`${id} não existe: nenhuma ferramenta devolveu essa evidência.`);
    else if (evidencia.sinal !== sinal) problemas.push(`${id} é ${NOMES[evidencia.sinal]}, e o campo ${sinal} pede ${NOMES[sinal]}.`);
    else if (!estaNaTelemetria(evidencia, respostas)) problemas.push(`${id} não aparece na resposta do MCP.`);
    else citadas.push(evidencia);
  }

  for (const id of new Set(laudo.explicacao.match(/\b[MLRT]\d+\b/g))) {
    if (!caderno.achar(id)) problemas.push(`A explicação cita ${id}, que não existe.`);
  }
  const lugares = new Set(caderno.todas().flatMap(({ lugar }) => (lugar ? [lugar.arquivo, `${lugar.arquivo}:${lugar.linha}`] : [])));
  for (const [lugar] of `${laudo.explicacao} ${laudo.correcao}`.matchAll(/\b[\w./-]+\.ts\b(:\d+)?/g)) {
    if (!lugares.has(lugar)) problemas.push(`O texto cita ${lugar}, que nenhuma evidência mostrou.`);
  }

  if (!laudo.metrica.trim()) problemas.push('Falta a métrica. Todo laudo precisa de uma, até o que não acha problema.');
  problemas.push(...oQueOLaudoIgnora(laudo, caderno, citadas));
  if (laudo.causa !== 'sem_problema') {
    const rastro = citadas.find(({ sinal }) => sinal === 'rastro');
    if (!laudo.rastro.trim()) problemas.push('Falta o rastro que mostra a causa.');
    else if (rastro && !rastro.lugar) {
      const servem = caderno.todas().filter(({ id, lugar }) => id.startsWith('R') && lugar);
      problemas.push(`${rastro.id} não passa por um trecho medido do nosso código. Os que passam: ${ids(servem) || 'nenhum'}.`);
    }
  }
  return problemas;
}

/** Um laudo com evidência verdadeira ainda pode contradizer as medidas, ou pular a principal. */
function oQueOLaudoIgnora({ causa }: LaudoDoModelo, caderno: Caderno, citadas: Evidencia[]): string[] {
  const medidas = caderno.todas().filter(({ sinal }) => sinal === 'metrica');
  const anormais = medidas.filter(({ foraDoNormal }) => foraDoNormal);
  if (causa === 'sem_problema') return anormais.length ? [`${ids(anormais)} saiu do normal, e o laudo diz que não há problema.`] : [];
  if (medidas.length && !anormais.length) return ['Todas as medidas lidas estão dentro da meta e do normal. Sem nenhuma fora, a causa é sem_problema.'];
  const recursos = anormais.filter(({ medida }) => medida !== 'duracao');
  if (!recursos.length || citadas.some((evidencia) => recursos.includes(evidencia))) return [];
  return [`O laudo não explica ${ids(recursos)}, recurso fora do normal. Reveja a causa e cite no campo metrica o recurso que a prova.`];
}

const ids = (evidencias: Evidencia[]) => evidencias.map(({ id }) => id).join(', ');

export const estaNaTelemetria = ({ prova }: Evidencia, respostas: Record<string, string>): boolean =>
  prova.length > 0 && prova.every(({ chamada, trecho }) => trecho !== '' && Boolean(respostas[chamada]?.includes(trecho)));
