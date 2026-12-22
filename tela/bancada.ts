import type { Defeito } from '../api/defeitos.ts';
import { DEFEITOS } from '../api/defeitos.ts';
import type { Versao } from '../carga/carga.ts';
import { investigar, type Passo } from '../investigacao/agente.ts';
import { avaliar } from '../investigacao/avaliar.ts';
import { CASOS, corrigir, lerCodigo, linhasDaFuncao, type Nota } from '../investigacao/casos.ts';
import { arquivoDaColeta, coletarTudo, provocar } from '../investigacao/coletar.ts';
import { type Faixa, montarFaixa } from '../investigacao/faixa.ts';
import { CAUSAS } from '../investigacao/laudo.ts';
import { type Coleta, conectar, lerColeta, repetir } from '../investigacao/mcp.ts';
import { type Canal, criarModelo } from '../investigacao/modelo.ts';

/** A rodada que a tela mostra é a de prova: gravada uma vez, depois de as instruções estarem prontas. */
export const RODADA = 'prova';

export interface Alvo {
  defeito: Defeito;
  versao: Versao;
}

export type Evento =
  | Passo
  | { tipo: 'carga'; texto: string }
  | { tipo: 'faixa'; faixa: Faixa }
  | { tipo: 'gabarito'; nota: Nota; certo: { causa: string; arquivo: string; funcao: string } | null; codigo: { comDefeito: Codigo; corrigida: Codigo } | null }
  | { tipo: 'erro'; motivo: string };

interface Codigo {
  arquivo: string;
  primeira: number;
  linhas: string[];
}

interface Partes {
  modelo: string;
  canal: Canal;
  gravadoEm: string;
  modeloAoVivo: boolean;
  /** Endereço do MCP do Grafana. Com ele, investigar provoca o defeito de verdade antes. */
  mcp: string | null;
}

export async function criarBancada({ modelo: nomeDoModelo, canal, gravadoEm, modeloAoVivo, mcp }: Partes) {
  // Uma investigação ao vivo passa a ser a que a tela mostra naquele caso.
  const novas = new Map<string, Coleta>();
  const nomeDe = ({ defeito, versao }: Alvo) => `${defeito}-${versao}`;
  const coletaDe = (alvo: Alvo) => novas.get(nomeDe(alvo)) ?? lerColeta(arquivoDaColeta(RODADA, alvo.defeito, alvo.versao));
  const placar = (await avaliar(RODADA)).map(({ defeito, versao, nota, laudo }) => ({ defeito, versao, nota, causa: laudo?.causa ?? null }));

  return {
    inicio: {
      modelo: nomeDoModelo,
      gravadoEm,
      modeloAoVivo,
      pilhaLigada: mcp !== null,
      coletadoEm: coletaDe({ defeito: 'conexoes', versao: 'com-defeito' }).janela.inicio,
      casos: DEFEITOS.map((id) => ({ id, titulo: CASOS[id].titulo, sintoma: CASOS[id].sintoma })),
      causas: CAUSAS,
      placar,
    },

    faixa(alvo: Alvo): Promise<Faixa> {
      const coleta = coletaDe(alvo);
      return montarFaixa(repetir(coleta), coleta.janela);
    },

    async *investigar(alvo: Alvo): AsyncGenerator<Evento> {
      if (mcp) yield* provocarAgora(alvo, mcp);
      const coleta = coletaDe(alvo);
      let laudo = null;
      for await (const passo of investigar({ consultar: repetir(coleta), modelo: criarModelo(nomeDoModelo, canal), janela: coleta.janela })) {
        if (passo.tipo === 'laudo') laudo = passo.laudo;
        yield passo;
      }
      yield { tipo: 'gabarito', nota: corrigir(laudo, alvo.defeito, alvo.versao), ...respostaCerta(alvo) };
    },
  };

  async function* provocarAgora(alvo: Alvo, url: string): AsyncGenerator<Evento> {
    const { consultar, fechar } = await conectar(url);
    try {
      yield { tipo: 'carga', texto: 'Mandando pedidos para a API ligada. São 75 segundos de carga e 10 para a telemetria chegar.' };
      const janela = await provocar(alvo.defeito, alvo.versao, Date.now() % 100_000);
      yield { tipo: 'carga', texto: 'Lendo métricas, registros e rastros pelo MCP do Grafana.' };
      const coleta = await coletarTudo(consultar, janela);
      novas.set(nomeDe(alvo), coleta);
      yield { tipo: 'faixa', faixa: await montarFaixa(repetir(coleta), janela) };
    } finally {
      await fechar();
    }
  }
}

export type Bancada = Awaited<ReturnType<typeof criarBancada>>;

function respostaCerta({ defeito, versao }: Alvo) {
  if (versao === 'corrigida') return { certo: null, codigo: null };
  const { causa, arquivo, funcao } = CASOS[defeito];
  return { certo: { causa: CAUSAS[causa], arquivo, funcao }, codigo: { comDefeito: recortar(arquivo, funcao), corrigida: recortar(arquivo, `${funcao}Corrigida`) } };
}

function recortar(arquivo: string, funcao: string): Codigo {
  const { primeira, ultima } = linhasDaFuncao(arquivo, funcao);
  return { arquivo, primeira, linhas: lerCodigo(arquivo).slice(primeira - 1, ultima) };
}
