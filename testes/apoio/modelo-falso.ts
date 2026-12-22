import type { Mensagem, Modelo } from '../../investigacao/modelo.ts';

export type Fala = [ferramenta: string, argumentos?: object] | string;

/** Um modelo que segue um roteiro: cada fala é uma chamada de ferramenta ou um texto solto. */
export function seguirRoteiro(...falas: Fala[]) {
  const conversas: Mensagem[][] = [];
  const modelo: Modelo = async (mensagens) => {
    conversas.push(structuredClone(mensagens));
    const fala = falas[conversas.length - 1] ?? 'fim do roteiro';
    const mensagem: Mensagem =
      typeof fala === 'string'
        ? { role: 'assistant', content: fala }
        : { role: 'assistant', content: '', tool_calls: [{ id: `c${conversas.length}`, type: 'function', function: { name: fala[0], arguments: JSON.stringify(fala[1] ?? {}) } }] };
    return { mensagem, gasto: { ms: 1, entrada: 10, saida: 5 } };
  };
  /** O que o modelo recebeu como resposta da última ferramenta, antes da ida de número `ida`. */
  const recebido = (ida: number) => conversas[ida - 1]!.at(-1)!.content;
  return { modelo, conversas, recebido };
}
