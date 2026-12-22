import type { Lugar, Metrica } from './consultas.ts';

export type Sinal = 'metrica' | 'log' | 'rastro';

export interface Evidencia {
  /** M1, L1, R1 ou T1: métrica, log, rastro ou trecho de um rastro aberto. */
  id: string;
  sinal: Sinal;
  resumo: string;
  /** Onde ela acende na faixa de tempo, em milissegundos. */
  inicio: number;
  fim: number;
  rota: string | null;
  /** Qual medida da faixa de cima mostra esta evidência. Só métrica tem. */
  medida?: Metrica;
  /** A medida passou da meta ou do limite. Só métrica tem. */
  foraDoNormal?: boolean;
  lugar: Lugar | null;
  /** Pedaços literais da resposta do MCP. É por eles que a conferência acha a evidência na telemetria. */
  prova: { chamada: string; trecho: string }[];
}

const LETRAS = { metrica: 'M', log: 'L', rastro: 'R', trecho: 'T' };

/** Numera tudo o que o investigador leu. Só o que está aqui pode ser citado no laudo. */
export function abrirCaderno() {
  const evidencias = new Map<string, Evidencia>();
  const contagem = { metrica: 0, log: 0, rastro: 0, trecho: 0 };
  return {
    anotar(tipo: keyof typeof LETRAS, dados: Omit<Evidencia, 'id' | 'sinal'>): Evidencia {
      const id = `${LETRAS[tipo]}${++contagem[tipo]}`;
      const evidencia: Evidencia = { id, sinal: tipo === 'trecho' ? 'rastro' : tipo, ...dados };
      evidencias.set(id, evidencia);
      return evidencia;
    },
    achar: (id: string) => evidencias.get(id),
    todas: () => [...evidencias.values()],
  };
}

export type Caderno = ReturnType<typeof abrirCaderno>;
