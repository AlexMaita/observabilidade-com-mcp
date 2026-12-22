import { z } from 'zod';
import type { Janela } from '../carga/carga.ts';
import type { Caderno, Evidencia } from './caderno.ts';
import { abrirRastro, acharRastros, ERROS_LIDOS, lerErros, lerMetrica, type Lugar, type Metrica, type Rastro, ROTAS, type Serie, type Trecho } from './consultas.ts';
import { acumular, crescimento } from './faixa.ts';
import type { Consultar } from './mcp.ts';
import { MAXIMO_DE_ATRASO_DO_LACO_S, metaDeDuracao, TAMANHO_DO_POOL } from './metas.ts';

// Ferramentas estreitas por cima do MCP do Grafana. O modelo escolhe o que olhar, e o código escreve a
// consulta, faz a conta e numera cada evidência.

export interface Ferramenta {
  nome: string;
  descricao: string;
  esquema: z.ZodObject;
  usar: (argumentos: Record<string, unknown>) => Promise<Evidencia[]>;
}

/** O modelo pediu algo que não existe. A mensagem volta para ele. */
export class PedidoInvalido extends Error {}

const COMECO_MS = 15_000;
const GRUPOS_DE_TRECHOS = 8;

export function criarFerramentas(consultar: Consultar, janela: Janela, caderno: Caderno): Ferramenta[] {
  const inicio = Date.parse(janela.inicio);
  const rastros = new Map<string, Rastro>();

  async function verRotas() {
    const pedidos = await lerMetrica(consultar, janela, 'pedidos');
    const duracao = await lerMetrica(consultar, janela, 'duracao');
    return ROTAS.flatMap((rota) => {
      const daRota = pedidos.dados.filter((serie) => serie.rota === rota);
      const tempos = duracao.dados.find((serie) => serie.rota === rota);
      if (!daRota.length || !tempos?.pontos.length) return [];
      const erros = daRota.filter((serie) => Number(serie.status) >= 500);
      const total = crescimento(daRota, inicio);
      const pico = maior(tempos);
      const primeiroErro = Math.min(...acumular(erros, inicio).flatMap(({ pontos }) => pontos.find(({ valor }) => valor > 0)?.quando ?? []));
      const comErro = erros.map((serie) => `${crescimento([serie], inicio)} com erro ${serie.status}`).filter((texto) => !texto.startsWith('0 '));
      const meta = metaDeDuracao(rota);
      const situacao = comErro.length || pico.valor > meta ? 'FORA DA META' : 'dentro da meta';
      return caderno.anotar('metrica', {
        resumo: `${rota}: ${total} pedidos, ${comErro.join(', ') || 'nenhum com erro'}. Duração (95%): ${segundos(noComeco(tempos, inicio))} no começo, pico de ${segundos(pico.valor)}, meta de ${segundos(meta)}${comErro.length ? `. Erros desde ${emQueSegundo(primeiroErro)} s` : ''}. ${situacao}`,
        ...trechoAlto(tempos, pico.valor),
        medida: 'duracao',
        rota,
        lugar: null,
        foraDoNormal: situacao === 'FORA DA META',
        prova: [
          ...daRota.map((serie) => ({ chamada: pedidos.chamada, trecho: serie.pontos.at(-1)!.trecho })),
          { chamada: duracao.chamada, trecho: pico.trecho },
        ],
      });
    });
  }

  async function verRecursos() {
    const conexoes = await lerMetrica(consultar, janela, 'conexoes');
    const notas = conexoes.dados.filter((serie) => maior(serie).valor > 0).map((serie) => anotarRecurso('conexoes', conexoes.chamada, serie, `conexões com o banco em uso por ${serie.rota}`, String, TAMANHO_DO_POOL, `o pool tem ${TAMANHO_DO_POOL}`, 'esta rota ocupa o pool inteiro, e as outras ficam sem conexão'));
    const medir = async (metrica: Metrica, nome: string, formato: (valor: number) => string, limite: number, regra: string, sentido: string) => {
      const { chamada, dados } = await lerMetrica(consultar, janela, metrica);
      return dados.map((serie) => anotarRecurso(metrica, chamada, serie, nome, formato, limite, regra, sentido));
    };
    return [
      ...notas,
      ...(await medir('fila', 'pedidos na fila esperando conexão com o banco', String, TAMANHO_DO_POOL, `normal até ${TAMANHO_DO_POOL - 1}`, 'há pedidos parados à espera de uma conexão')),
      ...(await medir('laco', 'maior atraso do laço de eventos', segundos, MAXIMO_DE_ATRASO_DO_LACO_S, `normal até ${segundos(MAXIMO_DE_ATRASO_DO_LACO_S)}`, 'com o laço parado toda rota espera, e até consulta rápida aparece lenta')),
    ];
  }

  /** Em que pedaço da janela aconteceu. É o que deixa juntar os três sinais. */
  const entre = (primeiro: number, ultimo: number) => `entre ${emQueSegundo(primeiro)} e ${emQueSegundo(ultimo)} s`;
  const emQueSegundo = (quando: number) => Math.max(0, Math.round((quando - inicio) / 1000));

  function anotarRecurso(medida: Metrica, chamada: string, serie: Serie, nome: string, formato: (valor: number) => string, limite: number, regra: string, sentido: string) {
    const pico = maior(serie);
    const ultimo = serie.pontos.at(-1)!;
    return caderno.anotar('metrica', {
      resumo: `${nome}: ${pico.valor === 0 ? 'sempre 0' : `${formato(noComeco(serie, inicio))} no começo, pico de ${formato(pico.valor)}, ${formato(ultimo.valor)} no fim`} (${regra}). ${pico.valor >= limite ? `FORA DO NORMAL: ${sentido}` : 'normal'}`,
      ...trechoAlto(serie, pico.valor),
      medida,
      rota: serie.rota,
      lugar: null,
      foraDoNormal: pico.valor >= limite,
      prova: [pico, ultimo].map(({ trecho }) => ({ chamada, trecho })),
    });
  }

  async function verErros({ rota }: { rota: (typeof ROTAS)[number] }) {
    const { chamada, dados } = await lerErros(consultar, janela, rota);
    const porMensagem = Map.groupBy(dados, (erro) => erro.mensagem);
    return [...porMensagem.values()].map((iguais) => {
      const primeiro = iguais[0]!;
      const quantos = dados.length === ERROS_LIDOS ? `${iguais.length} dos ${ERROS_LIDOS} primeiros` : `${iguais.length} de ${dados.length}`;
      return caderno.anotar('log', {
        resumo: `${rota}: "${primeiro.mensagem}" (${quantos} registros de erro, ${entre(primeiro.quando, iguais.at(-1)!.quando)}). ${primeiro.lugar ? `A pilha aponta ${noCodigo(primeiro.lugar)}` : 'A pilha não passa pelo nosso código'}`,
        inicio: primeiro.quando,
        fim: iguais.at(-1)!.quando,
        rota,
        lugar: primeiro.lugar,
        prova: [
          { chamada, trecho: primeiro.trecho },
          { chamada, trecho: primeiro.rastro },
        ],
      });
    });
  }

  async function listarRastros() {
    const { chamada, dados } = await acharRastros(consultar, janela);
    const grupos = Map.groupBy(dados, ({ raiz, codigo }) => `${raiz} ${codigo && noCodigo(codigo)}`);
    return [...grupos.values()].sort((a, b) => b.length - a.length).map((iguais) => {
      const maisLento = iguais.reduce((a, b) => (b.duracaoMs > a.duracaoMs ? b : a));
      const { codigo } = maisLento;
      const comErro = iguais.filter((rastro) => rastro.comErro).length;
      const instantes = iguais.map((rastro) => rastro.inicio);
      const nota = caderno.anotar('rastro', {
        resumo: `${maisLento.raiz}: ${iguais.length} lentos ou com erro (${comErro} com erro) ${entre(Math.min(...instantes), Math.max(...instantes))}, o maior com ${emSegundos(maisLento.duracaoMs)}. ${codigo ? `Trecho medido: "${codigo.nome}" em ${noCodigo(codigo)}, ${emSegundos(codigo.duracaoMs)}` : 'Sem trecho medido do nosso código'}`,
        inicio: maisLento.inicio,
        fim: maisLento.inicio + maisLento.duracaoMs,
        rota: maisLento.raiz.split(' ')[1] ?? null,
        lugar: codigo && { arquivo: codigo.arquivo, linha: codigo.linha },
        prova: [{ chamada, trecho: maisLento.id }, ...provarLugar(chamada, codigo)],
      });
      rastros.set(nota.id, maisLento);
      return nota;
    });
  }

  async function verRastro({ rastro: id }: { rastro: string }) {
    const rastro = rastros.get(id);
    if (!rastro) throw new PedidoInvalido(`Não existe rastro ${id}. Os que você já listou: ${[...rastros.keys()].join(', ') || 'nenhum, use listar_rastros'}.`);
    const { chamada, dados } = await abrirRastro(consultar, rastro.id);
    const grupos = Map.groupBy(dados, (trecho) => `${trecho.nome} ${trecho.detalhe}`);
    return [...grupos.values()]
      .sort((a, b) => somarDuracao(b) - somarDuracao(a))
      .slice(0, GRUPOS_DE_TRECHOS)
      .map((iguais) => {
        const primeiro = iguais[0]!;
        const { lugar } = primeiro;
        const nome = primeiro.detalhe ? `${primeiro.nome} [${primeiro.detalhe}]` : primeiro.nome;
        return caderno.anotar('trecho', {
          resumo: `${id}, ${nome}: ${iguais.length === 1 ? '1 vez' : `${iguais.length} vezes`}, ${emSegundos(somarDuracao(iguais))} no total${primeiro.comErro ? ', com erro' : ''}${lugar ? `, ${emSegundos(somarProprio(iguais))} fora de consultas e chamadas externas, em ${noCodigo(lugar)}` : ''}`,
          inicio: Math.min(...iguais.map((trecho) => trecho.inicio)),
          fim: Math.max(...iguais.map((trecho) => trecho.inicio + trecho.duracaoMs)),
          rota: rastro.raiz.split(' ')[1] ?? null,
          lugar,
          prova: [
            { chamada, trecho: `"startTimeMs":${primeiro.inicio}` },
            { chamada, trecho: `"name":${JSON.stringify(primeiro.nome)}` },
            ...provarLugar(chamada, lugar),
          ],
        });
      });
  }

  return [
    { nome: 'ver_rotas', descricao: 'Métricas de cada rota na janela: pedidos, erros e duração.', esquema: z.object({}), usar: verRotas },
    { nome: 'ver_recursos', descricao: 'Métricas dos recursos do servidor: conexões com o banco por rota, fila de espera e atraso do laço de eventos.', esquema: z.object({}), usar: verRecursos },
    { nome: 'ler_erros', descricao: 'Registros de erro de uma rota, agrupados por mensagem.', esquema: z.object({ rota: z.enum(ROTAS) }), usar: verErros as Ferramenta['usar'] },
    { nome: 'listar_rastros', descricao: 'Pedidos lentos ou com erro, agrupados por rota e trecho do código.', esquema: z.object({}), usar: listarRastros },
    { nome: 'abrir_rastro', descricao: 'Tudo o que um rastro da lista fez por dentro: consultas ao banco, chamadas externas e trechos do código.', esquema: z.object({ rastro: z.string().describe('número do rastro, como R1') }), usar: verRastro as Ferramenta['usar'] },
  ];
}

const maior = ({ pontos }: Serie) => pontos.reduce((a, b) => (b.valor > a.valor ? b : a));

function noComeco({ pontos }: Serie, inicio: number): number {
  const doComeco = pontos.filter(({ quando }) => quando <= inicio + COMECO_MS);
  return Math.max(0, ...doComeco.map(({ valor }) => valor));
}

/** Do primeiro ao último ponto que passou da metade do pico: é o pedaço da faixa que a evidência acende. */
function trechoAlto({ pontos }: Serie, pico: number) {
  const altos = pontos.filter(({ valor }) => valor >= pico / 2);
  return { inicio: altos[0]!.quando, fim: altos.at(-1)!.quando };
}

const provarLugar = (chamada: string, lugar: Lugar | null) =>
  lugar ? [`"code.file.path":"${lugar.arquivo}"`, `"code.line.number":${lugar.linha}`].map((trecho) => ({ chamada, trecho })) : [];

const somarProprio = (trechos: Trecho[]) => trechos.reduce((total, { proprioMs }) => total + proprioMs, 0);
const somarDuracao = (trechos: Trecho[]) => trechos.reduce((total, { duracaoMs }) => total + duracaoMs, 0);
const noCodigo = ({ arquivo, linha }: Lugar) => `${arquivo}:${linha}`;
const segundos = (valor: number) => `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} s`;
const emSegundos = (ms: number) => segundos(ms / 1000);
