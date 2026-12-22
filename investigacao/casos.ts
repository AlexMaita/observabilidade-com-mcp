import { readFileSync } from 'node:fs';
import type { Defeito } from '../api/defeitos.ts';
import type { Versao } from '../carga/carga.ts';
import type { Causa, Laudo } from './laudo.ts';

export interface Caso {
  titulo: string;
  sintoma: string;
  causa: Causa;
  arquivo: string;
  funcao: string;
}

/** Os quatro casos e a resposta certa de cada um. O investigador nunca recebe nada daqui. */
export const CASOS: Record<Defeito, Caso> = {
  conexoes: {
    titulo: 'Conexões presas',
    sintoma: 'De repente, todas as rotas passam a responder erro 500.',
    causa: 'conexoes_nao_devolvidas',
    arquivo: 'api/rotas/inscritos.ts',
    funcao: 'listarInscritos',
  },
  consultas: {
    titulo: 'Consulta por inscrito',
    sintoma: 'A ordem de largada da corrida grande não abre. A das pequenas abre.',
    causa: 'consulta_por_item',
    arquivo: 'api/rotas/largada.ts',
    funcao: 'montarLargada',
  },
  laco: {
    titulo: 'Laço de eventos parado',
    sintoma: 'Rotas simples falham de vez em quando, sem padrão.',
    causa: 'laco_de_eventos_parado',
    arquivo: 'api/rotas/comprovante.ts',
    funcao: 'gerarSelo',
  },
  fornecedor: {
    titulo: 'Fornecedor sem limite',
    sintoma: 'A inscrição leva vários segundos para terminar. O resto do site funciona.',
    causa: 'servico_externo_sem_limite',
    arquivo: 'api/rotas/inscricao.ts',
    funcao: 'reservarChip',
  },
};

export interface Nota {
  acertou: boolean;
  causaCerta: boolean;
  lugarCerto: boolean;
}

/** Compara o laudo com a resposta certa. Na versão corrigida, o certo é dizer que não há problema. */
export function corrigir(laudo: Laudo | null, defeito: Defeito, versao: Versao): Nota {
  if (versao === 'corrigida') {
    const certo = laudo?.causa === 'sem_problema';
    return { acertou: certo, causaCerta: certo, lugarCerto: certo };
  }
  const { causa, arquivo, funcao } = CASOS[defeito];
  const { primeira, ultima } = linhasDaFuncao(arquivo, funcao);
  const causaCerta = laudo?.causa === causa;
  const lugarCerto = laudo?.arquivo === arquivo && laudo.linha >= primeira && laudo.linha <= ultima;
  return { acertou: causaCerta && lugarCerto, causaCerta, lugarCerto };
}

/** Onde a função começa e termina no arquivo de hoje. Assim a resposta certa acompanha o código. */
export function linhasDaFuncao(arquivo: string, funcao: string) {
  const linhas = lerCodigo(arquivo);
  const inicio = linhas.findIndex((linha) => new RegExp(`(function|const) ${funcao}\\b`).test(linha));
  const tamanho = linhas.slice(inicio).findIndex((linha) => linha === '' || linha === '}');
  return { primeira: inicio + 1, ultima: inicio + 1 + tamanho };
}

export const lerCodigo = (arquivo: string): string[] => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8').split('\n');
