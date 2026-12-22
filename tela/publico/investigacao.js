import { contar, criar, numero } from './dom.js';

const FERRAMENTAS = {
  ver_rotas: 'Olhou as métricas das rotas',
  ver_recursos: 'Olhou os recursos do servidor',
  ler_erros: 'Leu os registros de erro',
  listar_rastros: 'Procurou rastros lentos ou com erro',
  abrir_rastro: 'Abriu um rastro',
};

/** Um passo da lista. `aoAcender` recebe as evidências que devem acender no percurso. */
export function escreverPasso(passo, aoAcender) {
  if (passo.tipo === 'desistencia') return criar('li', { class: 'passo recusado' }, criar('h4', {}, 'Parou sem laudo'), criar('p', {}, passo.motivo));
  if (passo.tipo === 'recusa') {
    return criar(
      'li',
      { class: 'passo recusado' },
      criar('h4', {}, 'Entregou um laudo, e a conferência recusou'),
      criar('ul', { class: 'problemas' }, passo.problemas.map((problema) => criar('li', {}, problema))),
      escreverGasto(passo.gasto),
      dobrar('Laudo recusado', criar('pre', {}, JSON.stringify(passo.laudo, null, 2))),
    );
  }
  if (passo.tipo === 'laudo') {
    return criar(
      'li',
      { class: 'passo' },
      criar('h4', {}, 'Entregou o laudo, e a conferência aceitou'),
      escreverGasto(passo.gasto),
      criar('button', { type: 'button', class: 'simples', aoclick: () => aoAcender(passo.citadas) }, 'Acender as evidências citadas'),
    );
  }
  const { ferramenta, argumentos, evidencias, falha, chamadas, gasto } = passo;
  const alvo = Object.values(argumentos ?? {}).join(', ');
  return criar(
    'li',
    { class: falha ? 'passo recusado' : 'passo' },
    criar('h4', {}, FERRAMENTAS[ferramenta] ?? `Chamou ${ferramenta}`, alvo && criar('span', { class: 'alvo' }, ` ${alvo}`)),
    falha && criar('p', {}, falha),
    !falha && !evidencias.length && criar('p', {}, 'Nada encontrado nesta janela.'),
    evidencias.length > 0 && criar('ul', { class: 'evidencias' }, evidencias.map((evidencia) => criar('li', {}, escreverEvidencia(evidencia, aoAcender)))),
    escreverGasto(gasto),
    chamadas.length > 0 && dobrar(contar(chamadas.length, 'consulta ao MCP', 'consultas ao MCP'), chamadas.map(escreverChamada)),
  );
}

function escreverEvidencia(evidencia, aoAcender) {
  return criar(
    'button',
    { type: 'button', class: 'evidencia', 'data-id': evidencia.id, 'aria-pressed': 'false', aoclick: () => aoAcender([evidencia]) },
    criar('b', { class: 'peito-na-lista' }, evidencia.id),
    criar('span', {}, evidencia.resumo),
  );
}

function escreverChamada(chamada) {
  const corte = chamada.indexOf(' ');
  return criar('div', {}, criar('p', {}, criar('code', {}, chamada.slice(0, corte))), criar('pre', {}, JSON.stringify(JSON.parse(chamada.slice(corte)), null, 2)));
}

const escreverGasto = ({ ms, entrada, saida }) => criar('p', { class: 'gasto' }, `O modelo leu ${numero(entrada)} tokens, escreveu ${numero(saida)} e levou ${numero(ms / 1000, 1)} s`);
const dobrar = (titulo, ...conteudo) => criar('details', {}, criar('summary', {}, titulo), ...conteudo);

export function escreverLaudo({ laudo, citadas }, causas, aoAcender) {
  const linha = (nome, ...valor) => criar('div', {}, criar('dt', {}, nome), criar('dd', {}, ...valor));
  return [
    criar('p', { class: 'causa' }, frase(causas[laudo.causa])),
    criar('p', {}, laudo.explicacao),
    criar(
      'dl',
      {},
      laudo.rota && linha('Rota', criar('code', {}, laudo.rota)),
      laudo.arquivo && linha('Código', criar('code', {}, `${laudo.arquivo}:${laudo.linha}`)),
      laudo.correcao && linha('Correção sugerida', laudo.correcao),
    ),
    criar('h4', {}, 'Evidências citadas'),
    criar('ul', { class: 'evidencias' }, citadas.map((evidencia) => criar('li', {}, escreverEvidencia(evidencia, aoAcender)))),
    dobrar(
      'Como cada uma foi conferida',
      criar('p', {}, 'O código procurou estes pedaços, letra por letra, na resposta que o MCP do Grafana devolveu:'),
      criar('ul', { class: 'provas' }, citadas.map(({ id, prova }) => criar('li', {}, criar('b', {}, id), prova.map(({ trecho }) => criar('code', {}, trecho))))),
    ),
  ];
}

export function escreverGabarito({ nota, certo, codigo }, laudo) {
  const partes = [];
  if (!certo) {
    partes.push(criar('p', { class: 'nota', 'data-certo': String(nota.acertou) }, nota.acertou ? 'Certo: nesta versão não há defeito.' : 'Errado: nesta versão não há defeito.'));
  } else {
    const falta = !laudo ? 'A investigação terminou sem laudo.' : nota.causaCerta ? 'A causa está certa, o lugar no código não.' : nota.lugarCerto ? 'O lugar no código está certo, a causa não.' : 'A causa e o lugar no código estão errados.';
    partes.push(
      criar('p', { class: 'nota', 'data-certo': String(nota.acertou) }, nota.acertou ? 'Certo: a causa e o lugar no código são estes mesmos.' : `Errado. ${falta}`),
      !nota.acertou && criar('p', {}, `Resposta certa: ${certo.causa}, em `, criar('code', {}, certo.arquivo), ', função ', criar('code', {}, certo.funcao), '.'),
    );
  }
  if (codigo) partes.push(criar('h4', {}, 'O defeito'), escreverCodigo(codigo.comDefeito, laudo), criar('h4', {}, 'A correção'), escreverCodigo(codigo.corrigida));
  return partes;
}

function escreverCodigo({ arquivo, primeira, linhas }, laudo) {
  const apontada = laudo?.arquivo === arquivo ? laudo.linha : null;
  return criar(
    'div',
    { class: 'codigo', tabindex: 0, role: 'region', 'aria-label': `Trecho de ${arquivo}` },
    criar('ol', { start: primeira }, linhas.map((linha, i) => criar('li', { class: primeira + i === apontada && 'apontada' }, criar('code', {}, linha || ' ')))),
  );
}

const frase = (texto) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}.`;
