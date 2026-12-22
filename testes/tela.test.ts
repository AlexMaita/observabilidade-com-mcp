import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { arquivoDoModelo } from '../investigacao/avaliar.ts';
import { lerServico } from '../investigacao/configuracao.ts';
import { lerGravacao, repetirModelo } from '../investigacao/modelo.ts';
import { criarBancada, type Evento, RODADA } from '../tela/bancada.ts';
import { criarServidor } from '../tela/servidor.ts';

describe('tela da demonstração', { timeout: 60_000 }, () => {
  let servidor: Server;
  let url: string;

  before(async () => {
    const gravacao = lerGravacao(arquivoDoModelo(RODADA));
    const canal = repetirModelo(gravacao);
    const bancada = await criarBancada({ modelo: gravacao.modelo, canal: async (corpo) => { await new Promise((pronto) => setTimeout(pronto, 5)); return canal(corpo); }, gravadoEm: gravacao.gravadoEm, modeloAoVivo: false, mcp: null });
    servidor = criarServidor(bancada).listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  }, { timeout: 60_000 });
  after(() => void servidor.close());

  const investigar = (corpo: unknown, origem = url) =>
    fetch(`${url}/api/investigar`, { method: 'POST', headers: { origin: origem, 'content-type': 'application/json' }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });
  const ALVO = { defeito: 'conexoes', versao: 'com-defeito' };

  it('investiga passo a passo e termina com a resposta certa ao lado', async () => {
    const eventos = (await (await investigar(ALVO)).text()).trim().split('\n').map((linha) => JSON.parse(linha) as Evento);
    assert.equal(eventos[0]!.tipo, 'consulta');
    const fim = eventos.at(-1)!;
    assert.ok(fim.tipo === 'gabarito' && fim.certo && fim.codigo);
    assert.equal(fim.certo.arquivo, 'api/rotas/inscritos.ts');
    assert.match(fim.codigo.comDefeito.linhas[0]!, /listarInscritos/);
  });

  it('faz uma investigação por vez', async () => {
    const primeira = investigar(ALVO);
    const segunda = await primeira.then(() => investigar(ALVO));
    assert.equal(segunda.status, 409);
    await (await primeira).text();
    await segunda.text();
    const terceira = await investigar(ALVO);
    assert.equal(terceira.status, 200);
    await terceira.text();
  });

  it('entrega as três faixas das duas versões e recusa caso que não existe', async () => {
    for (const versao of ['com-defeito', 'corrigida']) {
      const faixa = await (await fetch(`${url}/api/faixa?defeito=laco&versao=${versao}`)).json() as { medidas: unknown[]; registros: unknown[] };
      assert.equal(faixa.medidas.length, 5);
      assert.ok(faixa.registros.length > 10);
    }
    assert.equal((await fetch(`${url}/api/faixa?defeito=../../etc&versao=corrigida`)).status, 400);
  });

  it('recusa outra origem, outro domínio, corpo grande e corpo que não é JSON', async () => {
    assert.equal((await investigar(ALVO, 'https://exemplo.com')).status, 403);
    assert.equal((await investigar('x'.repeat(2000))).status, 400);
    assert.equal((await investigar('{')).status, 400);
    const status = await new Promise((pronto) => request(`${url}/`, { headers: { host: 'exemplo.com' } }, (resposta) => pronto(resposta.resume().statusCode)).end());
    assert.equal(status, 403);
  });

  it('serve só os arquivos da lista, com a política de conteúdo', async () => {
    const pagina = await fetch(url);
    assert.match(pagina.headers.get('content-security-policy')!, /default-src 'self'/);
    for (const caminho of ['/servidor.ts', '/..%2fpackage.json', '/.env']) assert.equal((await fetch(url + caminho)).status, 404);
    for (const nome of readdirSync('tela/publico')) {
      const texto = readFileSync(`tela/publico/${nome}`, 'utf8');
      assert.equal((await fetch(`${url}/${nome === 'index.html' ? '' : nome}`)).status, 200, nome);
      assert.doesNotMatch(texto, /innerHTML|https?:\/\/(?!www\.w3\.org)/, nome);
    }
  });
});

describe('configuração do modelo', () => {
  it('vazia usa a gravação, pela metade explica o que falta', () => {
    assert.equal(lerServico({}), null);
    assert.throws(() => lerServico({ LLM_MODEL: 'qwen3:4b-instruct' }), /juntos/);
    assert.throws(() => lerServico({ LLM_BASE_URL: 'nao-e-url', LLM_MODEL: 'x' }), /LLM_BASE_URL/);
  });

  it('pedido sem gravação explica como ligar o modelo', async () => {
    await assert.rejects(repetirModelo({ modelo: 'x', gravadoEm: '', respostas: {} })('{}'), /LLM_BASE_URL/);
  });
});
