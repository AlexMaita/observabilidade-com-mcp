import { criar, numero } from './dom.js';
import { serieDe } from './mural.js';

/** Os mesmos números das três faixas, para quem prefere ler ou não enxerga o desenho. */
export function escreverTabelas(faixa, medida, versao) {
  const { inicio } = faixa.janela;
  const segundo = (quando) => `${numero(Math.max(0, quando - inicio) / 1000, 0)} s`;
  const { nome, unidade, series } = serieDe(faixa, medida);
  const instantes = [...new Set(series.flatMap(({ pontos }) => pontos.map(({ quando }) => quando)))].sort((a, b) => a - b);
  const valorEm = (pontos, quando) => {
    const ponto = pontos.find((um) => um.quando === quando);
    return ponto ? numero(ponto.valor) : '';
  };
  const rastros = faixa.rastros.toSorted((a, b) => a.inicio - b.inicio);
  return criar(
    'div',
    { class: 'conjunto' },
    criar('h3', {}, versao === 'corrigida' ? 'Versão corrigida' : 'Versão com defeito'),
    escreverTabela(`${nome} (${unidade})`, ['Tempo', ...series.map(({ rota }) => rota ?? 'Servidor')], instantes.map((quando) => [segundo(quando), ...series.map(({ pontos }) => valorEm(pontos, quando))])),
    escreverTabela('Registros a cada 3 segundos', ['Tempo', 'Normais', 'De erro'], faixa.registros.map(({ quando, normais, erros }) => [segundo(quando), numero(normais), numero(erros)])),
    escreverTabela('Rastros lentos ou com erro', ['Tempo', 'Pedido', 'Duração (s)', 'Erro'], rastros.map(({ inicio: quando, raiz, duracaoMs, comErro }) => [segundo(quando), raiz, numero(duracaoMs / 1000), comErro ? 'sim' : 'não'])),
  );
}

export function escreverTabela(titulo, colunas, linhas) {
  return criar(
    'div',
    { class: 'rolagem', tabindex: 0, role: 'region', 'aria-label': titulo },
    criar(
      'table',
      {},
      criar('caption', {}, titulo),
      criar('thead', {}, criar('tr', {}, colunas.map((coluna) => criar('th', { scope: 'col' }, coluna)))),
      criar('tbody', {}, linhas.map(([primeira, ...resto]) => criar('tr', {}, criar('th', { scope: 'row' }, primeira), resto.map((celula) => criar('td', {}, celula))))),
    ),
  );
}
