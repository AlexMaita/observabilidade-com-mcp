import { achar, contar, criar, dia } from './dom.js';
import { escreverGabarito, escreverLaudo, escreverPasso } from './investigacao.js';
import { desenharPercurso, lerInstante, medirEscalas, ROTAS, serieDe } from './mural.js';
import { escreverTabela, escreverTabelas } from './tabelas.js';

const estado = { inicio: null, defeito: 'conexoes', versao: 'com-defeito', medida: 'erros', comparando: false, faixas: {}, acesas: [], ocupado: false };
const outra = (versao) => (versao === 'corrigida' ? 'com-defeito' : 'corrigida');
const NOMES = { 'com-defeito': 'Com defeito', corrigida: 'Corrigida' };

try {
  estado.inicio = await pedir('/api/inicio');
  montarPagina();
  await abrirCaso();
} catch (erro) {
  mostrarErro(erro);
}

function montarPagina() {
  const { modelo, gravadoEm, coletadoEm, modeloAoVivo, pilhaLigada, casos, placar, causas } = estado.inicio;
  achar('#modo').textContent = modeloAoVivo
    ? `Modelo ao vivo: ${modelo}. Telemetria ${pilhaLigada ? 'lida agora no Grafana' : `gravada em ${dia(coletadoEm)}`}.`
    : `Demonstração: telemetria real de ${dia(coletadoEm)} e respostas do ${modelo} gravadas em ${dia(gravadoEm)}.`;

  achar('#casos').append(...casos.map(({ id, sintoma }) =>
    criar('button', { type: 'button', 'data-caso': id, aoclick: () => trocar({ defeito: id }) }, sintoma),
  ));
  for (const opcao of document.querySelectorAll('[name=versao]')) opcao.addEventListener('change', () => trocar({ versao: opcao.value }));
  achar('#medida').addEventListener('change', ({ target }) => {
    estado.medida = target.value;
    desenhar();
  });
  achar('#comparar').addEventListener('click', async () => {
    estado.comparando = !estado.comparando;
    await abrirFaixas();
  });
  achar('#investigar').addEventListener('click', investigar);

  achar('#legenda').append(...Object.entries(ROTAS).map(([rota, { cor }]) => criar('li', {}, criar('i', { class: `amostra rota-${cor}` }), rota)));
  const certos = placar.filter(({ nota }) => nota.acertou).length;
  achar('#placar').append(
    criar('p', {}, `${certos} de ${placar.length} certas, com o ${modeloAoVivo ? 'modelo gravado' : modelo}. Cada caso foi gravado uma vez, depois de as instruções estarem prontas.`),
    escreverTabela('', ['Caso', 'Versão', 'Causa no laudo', 'Resultado'], placar.map(({ defeito, versao, nota, causa }) => [
      casos.find(({ id }) => id === defeito).titulo,
      NOMES[versao],
      causa ? causas[causa] : 'nenhuma',
      nota.acertou ? 'certo' : !causa ? 'sem laudo' : nota.causaCerta ? 'causa certa, lugar errado' : nota.lugarCerto ? 'lugar certo, causa errada' : 'errado',
    ])),
  );
  new ResizeObserver(() => {
    // Mudar o tamanho da janela não é evidência nova: redesenha sem acender de novo.
    achar('#percursos').classList.add('parado');
    desenhar();
  }).observe(achar('#percursos'));
}

async function trocar(mudanca) {
  if (estado.ocupado) return;
  Object.assign(estado, mudanca);
  await abrirCaso();
}

async function abrirCaso() {
  for (const botao of document.querySelectorAll('[data-caso]')) botao.setAttribute('aria-pressed', String(botao.dataset.caso === estado.defeito));
  estado.medida = 'erros';
  estado.acesas = [];
  achar('#passos').replaceChildren();
  achar('#andamento').textContent = 'O investigador ainda não olhou esta janela. Ele só enxerga a telemetria: não sabe qual defeito está ligado nem se há um.';
  achar('#laudo').replaceChildren(criar('p', { class: 'fraco' }, 'Sai no fim da investigação, com as evidências, o arquivo e a linha.'));
  await abrirFaixas();
}

async function abrirFaixas() {
  const { defeito } = estado;
  achar('#comparar').setAttribute('aria-pressed', String(estado.comparando));
  achar('#comparar').textContent = estado.versao === 'corrigida' ? 'Comparar com a versão com defeito' : 'Comparar com a corrigida';
  try {
    for (const versao of versoesNaTela()) estado.faixas[`${defeito} ${versao}`] ??= await pedir(`/api/faixa?${new URLSearchParams({ defeito, versao })}`);
    desenhar();
  } catch (erro) {
    mostrarErro(erro);
  }
}

function versoesNaTela() {
  return estado.comparando ? [estado.versao, outra(estado.versao)] : [estado.versao];
}

function desenhar() {
  const versoes = versoesNaTela();
  const faixas = versoes.map((versao) => estado.faixas[`${estado.defeito} ${versao}`]);
  if (!faixas.every(Boolean) || !achar('#percursos').clientWidth) return;
  const { medida, acesas, comparando } = estado;
  const escalas = medirEscalas(faixas, medida);

  const seletor = achar('#medida');
  if (!seletor.options.length) seletor.append(...faixas[0].medidas.map(({ id, nome }) => criar('option', { value: id }, nome)));
  seletor.value = medida;

  const lugar = achar('#percursos');
  lugar.classList.toggle('lado-a-lado', comparando);
  const quadros = versoes.map((versao) => criar('figure', { class: 'percurso', tabindex: 0 }, comparando && criar('figcaption', {}, NOMES[versao])));
  lugar.replaceChildren(...quadros);
  quadros.forEach((quadro, i) => {
    const vista = { faixa: faixas[i], medida, escalas, acesas: i === 0 ? acesas : [], versao: versoes[i] };
    const desenho = desenharPercurso(Math.floor(quadro.clientWidth), vista);
    quadro.append(desenho);
    ligarLeitura(quadro, desenho, vista);
  });

  const comRota = serieDe(faixas[0], medida).series.some(({ rota }) => rota);
  achar('#legenda').hidden = !comRota;
  achar('#comparacao').hidden = !comparando;
  achar('#comparacao').textContent = versoes.map((versao, i) => `${NOMES[versao]}: ${contar(faixas[i].pedidos.total, 'pedido', 'pedidos')}, ${contar(faixas[i].pedidos.comErro, 'com erro', 'com erro')}.`).join(' ') + ' As duas receberam o mesmo roteiro de pedidos e usam a mesma escala.';
  achar('#tabelas > div').replaceChildren(...versoes.map((versao, i) => escreverTabelas(faixas[i], medida, versao)));
  for (const botao of document.querySelectorAll('.evidencia')) botao.setAttribute('aria-pressed', String(acesas.some(({ id }) => id === botao.dataset.id)));
}

/** Passar o ponteiro ou usar as setas mostra os números daquele instante. */
function ligarLeitura(quadro, desenho, vista) {
  const leitura = criar('div', { class: 'leitura', role: 'status', hidden: true });
  const cursor = desenho.querySelector('.cursor');
  const chao = desenho.querySelector('.chao');
  const [de, ate] = [Number(chao.getAttribute('x1')), Number(chao.getAttribute('x2'))];
  const duracao = (vista.faixa.janela.fim - vista.faixa.janela.inicio) / 1000;
  let segundo = 20;
  quadro.append(leitura);

  const mostrar = (novo) => {
    segundo = Math.max(0, Math.min(duracao, Math.round(novo / 3) * 3));
    const x = de + (segundo / duracao) * (ate - de);
    cursor.setAttribute('x1', x);
    cursor.setAttribute('x2', x);
    cursor.setAttribute('visibility', 'visible');
    leitura.replaceChildren(lerInstante(vista, segundo));
    leitura.hidden = false;
    leitura.style.left = `${Math.max(0, x > quadro.clientWidth / 2 ? x - leitura.offsetWidth - 12 : Math.min(x + 12, quadro.clientWidth - leitura.offsetWidth))}px`;
  };
  const esconder = () => {
    cursor.setAttribute('visibility', 'hidden');
    leitura.hidden = true;
  };
  desenho.addEventListener('pointermove', ({ offsetX }) => mostrar(((offsetX - de) / (ate - de)) * duracao));
  desenho.addEventListener('pointerleave', esconder);
  quadro.addEventListener('blur', esconder);
  quadro.addEventListener('keydown', (tecla) => {
    const passo = { ArrowLeft: -3, ArrowRight: 3 }[tecla.key];
    if (tecla.key === 'Escape') esconder();
    if (!passo) return;
    tecla.preventDefault();
    mostrar(segundo + passo);
  });
}

function acender(evidencias) {
  estado.acesas = evidencias;
  const medidas = evidencias.filter(({ medida }) => medida);
  estado.medida = (medidas.find(({ foraDoNormal }) => foraDoNormal) ?? medidas[0])?.medida ?? estado.medida;
  achar('#percursos').classList.remove('parado');
  desenhar();
}

/** Quem clica em uma evidência quer ver a faixa. Em tela baixa ela pode ter ficado para cima. */
function mostrarNaFaixa(evidencias) {
  acender(evidencias);
  const lugar = achar('#percursos');
  if (lugar.getBoundingClientRect().top < 0) lugar.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

async function investigar() {
  const alvo = { defeito: estado.defeito, versao: estado.versao };
  estado.acesas = [];
  ocupar(true);
  esconderErro();
  achar('#passos').replaceChildren();
  achar('#laudo').replaceChildren(criar('p', { class: 'fraco' }, 'Esperando o investigador terminar.'));
  achar('#andamento').textContent = 'Esperando o modelo escolher o primeiro passo.';
  desenhar();
  let entrega = null;
  let idas = 0;
  try {
    for await (const evento of transmitir('/api/investigar', alvo)) {
      if (evento.tipo === 'erro') throw new Error(evento.motivo);
      if (evento.tipo === 'carga') achar('#andamento').textContent = evento.texto;
      else if (evento.tipo === 'faixa') {
        estado.faixas[`${alvo.defeito} ${alvo.versao}`] = evento.faixa;
        desenhar();
      } else if (evento.tipo === 'gabarito') {
        achar('#laudo').append(...escreverGabarito(evento, entrega?.laudo).filter(Boolean));
      } else {
        idas++;
        achar('#passos').append(escreverPasso(evento, mostrarNaFaixa));
        achar('#andamento').textContent = `${contar(idas, 'passo', 'passos')} até aqui. Esperando o modelo escolher o próximo.`;
        if (evento.tipo === 'laudo') {
          entrega = evento;
          achar('#laudo').replaceChildren(...escreverLaudo(evento, estado.inicio.causas, mostrarNaFaixa));
        }
        if (evento.tipo === 'desistencia') achar('#laudo').replaceChildren(criar('p', {}, 'O investigador parou sem um laudo aceito.'));
        acender(evento.evidencias ?? evento.citadas ?? []);
      }
    }
    achar('#andamento').textContent = `Terminou em ${contar(idas, 'passo', 'passos')}. Clique em uma evidência para acender o pedaço que ela leu.`;
  } catch (erro) {
    achar('#andamento').textContent = 'A investigação parou antes do fim.';
    mostrarErro(erro);
  } finally {
    ocupar(false);
  }
}

function ocupar(sim) {
  estado.ocupado = sim;
  achar('#investigar').textContent = sim ? 'Investigando' : 'Investigar';
  for (const controle of document.querySelectorAll('#investigar, [data-caso], [name=versao]')) controle.disabled = sim;
}

async function pedir(caminho) {
  const resposta = await fetch(caminho);
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(dados.erro);
  return dados;
}

/** Lê um evento por linha, conforme o servidor manda. */
async function* transmitir(caminho, corpo) {
  const resposta = await fetch(caminho, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!resposta.ok) throw new Error((await resposta.json()).erro);
  const leitor = resposta.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = '';
  for (let parte = await leitor.read(); !parte.done; parte = await leitor.read()) {
    const linhas = (resto + parte.value).split('\n');
    resto = linhas.pop();
    for (const linha of linhas) yield JSON.parse(linha);
  }
}

function mostrarErro(erro) {
  achar('#erro').textContent = erro instanceof TypeError ? 'A tela perdeu o contato com o servidor. Confira se "npm run tela" continua aberto e recarregue a página.' : erro.message;
  achar('#erro').hidden = false;
}

function esconderErro() {
  achar('#erro').hidden = true;
}
