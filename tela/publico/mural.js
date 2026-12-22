import { contar, criar, desenhar, numero } from './dom.js';

// O percurso: três faixas de uma pista no mesmo relógio. Cada evidência acende o pedaço que leu.

export const ROTAS = {
  '/corridas': { cor: 1, traco: '' },
  '/corridas/:id/inscritos': { cor: 2, traco: '' },
  '/corridas/:id/largada': { cor: 3, traco: '7 3' },
  '/inscricoes': { cor: 4, traco: '2 3' },
  '/inscricoes/:id/comprovante': { cor: 5, traco: '9 3 2 3' },
};
const FAIXAS = [
  { sinal: 'metrica', altura: 118 },
  { sinal: 'log', altura: 52 },
  { sinal: 'rastro', altura: 76 },
];
const TITULO = 20;
const PEITOS = 28;
const RODAPE = 34;
const RESPIRO = 16;

/** O topo de cada escala. Duas janelas comparadas usam a mesma. */
export function medirEscalas(faixas, medida) {
  const topo = (valores, minimo) => redondo(Math.max(minimo, ...valores));
  return {
    metrica: topo(faixas.flatMap((faixa) => serieDe(faixa, medida).series.flatMap(({ pontos }) => pontos.map(({ valor }) => valor))), medida === 'laco' ? 0.1 : medida === 'duracao' ? 0.5 : 4),
    log: topo(faixas.flatMap(({ registros }) => registros.map(({ normais, erros }) => normais + erros)), 5),
    rastro: topo(faixas.flatMap(({ rastros }) => rastros.map(({ duracaoMs }) => duracaoMs / 1000)), 0.5),
  };
}

export const serieDe = (faixa, medida) => faixa.medidas.find(({ id }) => id === medida);

export function desenharPercurso(largura, { faixa, medida, escalas, acesas, versao }) {
  const { inicio, virada, fim } = faixa.janela;
  const margem = largura < 480 ? 34 : 46;
  const x = (quando) => margem + ((quando - inicio) / (fim - inicio)) * (largura - margem - RESPIRO);
  const { nome, unidade, series } = serieDe(faixa, medida);
  const titulos = {
    metrica: `Métrica: ${nome.charAt(0).toLowerCase()}${nome.slice(1)}${unidade === 's' ? ', em segundos' : ''}`,
    log: 'Registros a cada 3 segundos',
    rastro: largura < 480 ? 'Rastros, em segundos' : 'Rastros lentos ou com erro, duração em segundos',
  };

  let topo = 0;
  const camadas = [];
  const areas = {};
  for (const { sinal, altura } of FAIXAS) {
    const base = topo + TITULO + PEITOS + altura;
    const y = (valor) => base - (Math.min(valor, escalas[sinal]) / escalas[sinal]) * altura;
    areas[sinal] = { topo, base, y };
    camadas.push(
      desenhar('text', { x: 10, y: topo + 16, class: 'titulo' }, titulos[sinal]),
      ...[0, escalas[sinal] / 2, escalas[sinal]].filter((valor) => sinal === 'metrica' || valor !== escalas[sinal] / 2).flatMap((valor) => [
        desenhar('line', { x1: margem, x2: largura - RESPIRO, y1: y(valor), y2: y(valor), class: valor ? 'grade' : 'chao' }),
        desenhar('text', { x: margem - 6, y: y(valor) + 4, class: 'eixo', 'text-anchor': 'end' }, numero(valor)),
      ]),
    );
    topo = base + RESPIRO;
    if (sinal !== 'rastro') camadas.push(desenhar('line', { x1: 0, x2: largura, y1: topo, y2: topo, class: 'divisa' }));
  }
  camadas.push(...legendar(areas.log.topo, 'rect', ['normal', 'normais'], ['com-erro', 'de erro']), ...legendar(areas.rastro.topo, 'circle', ['ponto', 'lentos'], ['ponto com-erro', 'com erro']));
  const altura = topo + RODAPE;

  /** O que cada marca quer dizer, no canto direito do título da faixa. */
  function legendar(topoDaFaixa, forma, primeira, segunda) {
    const y = topoDaFaixa + 16;
    return [[largura - 138, primeira], [largura - 72, segunda]].flatMap(([esquerda, [classe, texto]]) => [
      desenhar(forma, { x: esquerda, y: y - 9, width: 9, height: 9, cx: esquerda + 4.5, cy: y - 4.5, r: 3.5, class: classe }),
      desenhar('text', { x: esquerda + 14, y, class: 'eixo' }, texto),
    ]);
  }

  const linhas = series.map(({ rota, pontos }) => {
    const { cor, traco } = ROTAS[rota] ?? { cor: 'unica', traco: '' };
    const d = pontos.map(({ quando, valor }, i) => `${i ? 'L' : 'M'}${x(quando).toFixed(1)} ${areas.metrica.y(valor).toFixed(1)}`).join('');
    return desenhar('path', { d, class: `linha rota-${cor}`, 'stroke-dasharray': traco });
  });

  const larguraDaBarra = Math.max(2, x(inicio + 3000) - x(inicio) - 2);
  const barras = faixa.registros.filter(({ quando }) => quando - 3000 < fim).flatMap(({ quando, normais, erros }) => {
    const { y } = areas.log;
    const esquerda = Math.max(margem, x(quando - 3000) + 1);
    const barra = (de, ate, classe) => desenhar('rect', { x: esquerda, y: y(ate), width: Math.max(0, Math.min(larguraDaBarra, largura - RESPIRO - esquerda)), height: y(de) - y(ate), class: classe });
    return [normais && barra(0, normais, 'normal'), erros && barra(normais, normais + erros, 'com-erro')];
  });

  const pontos = faixa.rastros
    .filter(({ inicio: quando }) => quando >= inicio && quando <= fim)
    .map(({ inicio: quando, duracaoMs, comErro }) => desenhar('circle', { cx: x(quando), cy: areas.rastro.y(duracaoMs / 1000), r: 3.5, class: comErro ? 'ponto com-erro' : 'ponto' }));

  const vazias = [
    !faixa.registros.length && ['log', 'Nenhum registro nesta janela'],
    !faixa.rastros.length && ['rastro', 'Nenhum pedido lento ou com erro nesta janela'],
  ].filter(Boolean).map(([sinal, texto]) => desenhar('text', { x: margem + 10, y: areas[sinal].base - 20, class: 'vazia' }, texto));

  const tempos = Array.from({ length: 6 }, (_, i) => i * 15);
  const relogio = tempos.map((segundo) =>
    desenhar('text', { x: x(inicio + segundo * 1000), y: topo + 20, class: 'eixo', 'text-anchor': segundo ? 'middle' : 'start' }, `${segundo} s`),
  );

  return desenhar(
    'svg',
    { width: largura, height: altura, viewBox: `0 0 ${largura} ${altura}`, role: 'img', 'aria-label': descrever(faixa, nome, versao) },
    versao === 'com-defeito' && largada(x(virada), topo),
    camadas,
    barras,
    pontos,
    linhas,
    vazias,
    acender(acesas, areas, x, largura, margem),
    relogio,
    desenhar('line', { x1: 0, x2: 0, y1: 0, y2: topo, class: 'cursor', visibility: 'hidden' }),
  );
}

/** A linha quadriculada marca quando o defeito foi ligado. */
function largada(x, altura) {
  const lado = 4;
  const casas = Array.from({ length: Math.floor(altura / lado) }, (_, i) => `M${x + (i % 2 ? 0 : -lado)} ${i * lado}h${lado}v${lado}h${-lado}z`).join('');
  return desenhar('g', { class: 'largada' }, desenhar('path', { d: casas }), desenhar('text', { x: x + 8, y: altura - 3 }, 'defeito ligado'));
}

function acender(acesas, areas, x, largura, margem) {
  const larguraDoPeito = largura < 480 ? 28 : 34;
  return ['metrica', 'log', 'rastro'].flatMap((sinal) => {
    const { topo, base } = areas[sinal];
    const daFaixa = acesas
      .filter((evidencia) => evidencia.sinal === sinal)
      .map(({ id, inicio, fim }) => {
        const de = Math.max(margem, x(inicio) - 3);
        const ate = Math.min(largura - RESPIRO, Math.max(x(fim) + 3, de + 6));
        return { id, de, ate, meio: (de + ate) / 2 };
      })
      .sort((a, b) => a.meio - b.meio);
    const lugares = enfileirar(daFaixa.map(({ meio }) => meio - larguraDoPeito / 2), larguraDoPeito + 4, margem, largura - RESPIRO - larguraDoPeito);
    const alto = topo + TITULO + 4;
    return [
      ...daFaixa.map(({ de, ate }) => desenhar('rect', { x: de, y: topo + TITULO + PEITOS - 1, width: ate - de, height: base - topo - TITULO - PEITOS + 1, class: 'luz' })),
      ...daFaixa.map(({ id, meio }, i) =>
        desenhar(
          'g',
          { class: 'peito' },
          desenhar('line', { x1: lugares[i] + larguraDoPeito / 2, x2: meio, y1: alto + 18, y2: topo + TITULO + PEITOS + 2 }),
          desenhar('rect', { x: lugares[i], y: alto, width: larguraDoPeito, height: 20, rx: 2 }),
          desenhar('circle', { cx: lugares[i] + 3.5, cy: alto + 3.5, r: 1.2 }),
          desenhar('circle', { cx: lugares[i] + larguraDoPeito - 3.5, cy: alto + 3.5, r: 1.2 }),
          desenhar('text', { x: lugares[i] + larguraDoPeito / 2, y: alto + 15, 'text-anchor': 'middle' }, id),
        ),
      ),
    ];
  });
}

/** Coloca os números lado a lado, o mais perto possível do ponto de cada um, sem sobrepor. */
function enfileirar(desejados, passo, minimo, maximo) {
  const lugares = [];
  for (const desejado of desejados) lugares.push(Math.max(desejado, minimo, (lugares.at(-1) ?? -Infinity) + passo));
  for (let i = lugares.length - 1, limite = maximo; i >= 0; i--, limite -= passo) lugares[i] = Math.min(lugares[i], limite);
  return lugares;
}

/** O que cada faixa marca em um instante. Aparece ao passar o ponteiro ou andar com as setas. */
export function lerInstante({ faixa, medida }, segundo) {
  const quando = faixa.janela.inicio + segundo * 1000;
  const { series, unidade, nome } = serieDe(faixa, medida);
  const perto = (lista, campo) => lista.filter((item) => Math.abs(item[campo] - quando) <= 1500);
  const registros = perto(faixa.registros, 'quando')[0];
  const rastros = perto(faixa.rastros, 'inicio');
  return criar(
    'div',
    {},
    criar('strong', {}, `${numero(segundo, 0)} s`),
    criar('ul', {}, series.map(({ rota, pontos }) => {
      const ponto = perto(pontos, 'quando')[0];
      return ponto && criar('li', {}, criar('i', { class: `amostra rota-${ROTAS[rota]?.cor ?? 'unica'}` }), `${rota ?? nome}: ${numero(ponto.valor)} ${unidade}`);
    })),
    criar('p', {}, registros ? `${contar(registros.erros, 'erro', 'erros')} em ${contar(registros.normais + registros.erros, 'registro', 'registros')}` : 'Nenhum registro'),
    criar('p', {}, contar(rastros.length, 'rastro lento ou com erro', 'rastros lentos ou com erro')),
  );
}

function descrever({ pedidos, rastros }, nome, versao) {
  return `Janela de pouco mais de um minuto da versão ${versao === 'corrigida' ? 'corrigida' : 'com defeito'}. ${contar(pedidos.total, 'pedido', 'pedidos')}, ${contar(pedidos.comErro, 'com erro', 'com erro')}, ${contar(rastros.length, 'rastro lento ou com erro', 'rastros lentos ou com erro')}. Primeira faixa: ${nome}. Os números estão na tabela abaixo.`;
}

/** Sobe para o próximo topo de escala que se lê bem. */
function redondo(valor) {
  const potencia = 10 ** Math.floor(Math.log10(valor));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((fator) => fator * potencia).find((topo) => topo >= valor * 0.999);
}
