import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, afterEach, before, describe, it } from 'node:test';
import { setTimeout as dormir } from 'node:timers/promises';
import { criarApi } from '../api/app.ts';
import type { Defeito } from '../api/defeitos.ts';
import { criarFornecedor } from '../api/fornecedor.ts';
import { voltasPara } from '../api/rotas/comprovante.ts';
import { abrirBancoDeTeste } from './apoio/banco-pglite.ts';

const FOLGA = { timeout: 60_000 };
const ERRO_GENERICO = { erro: 'Não foi possível concluir o pedido. Tente de novo em instantes.' };
const INSCRICAO = { corrida_id: 2, equipe_id: 1, apelido: 'Carga 1', segundos_por_km: 300 };

describe('os quatro defeitos', FOLGA, () => {
  let base: Awaited<ReturnType<typeof abrirBancoDeTeste>>;
  let api: ReturnType<typeof criarApi>;
  const fornecedor = criarFornecedor();
  let enderecoDoFornecedor = '';

  before(async () => {
    base = await abrirBancoDeTeste();
    fornecedor.listen(0, '127.0.0.1');
    await once(fornecedor, 'listening');
    enderecoDoFornecedor = `http://127.0.0.1:${(fornecedor.address() as AddressInfo).port}`;
    api = criarApi({ banco: base.banco, fornecedor: enderecoDoFornecedor, voltasDoSelo: voltasPara(2000), registrar: false });
    await api.listen({ port: 0, host: '127.0.0.1' });
  }, FOLGA);

  after(async () => {
    await api.close();
    fornecedor.close();
    await base.fechar();
  }, FOLGA);

  afterEach(async () => {
    base.feito.demoraMs = 0;
    for (const nome of ['conexoes', 'consultas', 'laco', 'fornecedor']) await recomecar(nome as Defeito);
  });

  const ligar = (nome: Defeito) => api.inject({ method: 'POST', url: `/defeitos/${nome}/ligar` });
  const recomecar = (nome: Defeito) => api.inject({ method: 'POST', url: `/defeitos/${nome}/recomecar` });
  const inscritos = () => api.inject('/corridas/1/inscritos');
  const atrasarFornecedor = (ms: number) => fetch(`${enderecoDoFornecedor}/atraso/${ms}`, { method: 'PUT' });

  it('conexões: quatro pedidos respondem, o quinto falha, e recomeçar devolve o que ficou preso', async () => {
    await ligar('conexoes');
    for (let i = 0; i < 4; i++) assert.equal((await inscritos()).statusCode, 200);

    const quinto = await inscritos();
    assert.equal(quinto.statusCode, 500);
    assert.deepEqual(quinto.json(), ERRO_GENERICO);
    assert.equal((await api.inject('/corridas')).statusCode, 500, 'as outras rotas ficam sem conexão também');

    await recomecar('conexoes');
    for (let i = 0; i < 9; i++) assert.equal((await inscritos()).statusCode, 200);
  });

  it('consultas: a largada faz uma consulta por inscrito, e a corrigida faz uma só', async () => {
    const contar = async () => {
      const antes = base.feito.consultas;
      const resposta = await api.inject('/corridas/2/largada');
      return { quantas: base.feito.consultas - antes, fila: resposta.json() };
    };
    const corrigida = await contar();
    await ligar('consultas');
    const comDefeito = await contar();

    assert.equal(corrigida.quantas, 1);
    assert.equal(comDefeito.quantas, 13, 'uma da lista e doze das equipes');
    assert.deepEqual(comDefeito.fila, corrigida.fila);
  });

  it('consultas: com 1200 inscritos a rota passa do prazo, e a corrigida responde', async () => {
    base.feito.demoraMs = 1;
    assert.equal((await api.inject('/corridas/1/largada')).statusCode, 200);
    await ligar('consultas');
    const lenta = await api.inject('/corridas/1/largada');
    assert.equal(lenta.statusCode, 503);
    assert.deepEqual(lenta.json(), ERRO_GENERICO);
    assert.equal((await api.inject('/corridas/2/largada')).statusCode, 200, 'com 12 inscritos o defeito não aparece');
  });

  it('laço: gerar um selo derruba o pedido de outra rota, e a corrigida não atrapalha ninguém', async () => {
    // O vizinho está no meio de uma consulta de 60 ms quando a conta do selo começa.
    const vizinhoDuranteOSelo = async () => {
      base.feito.demoraMs = 60;
      const vizinho = api.inject('/corridas').then((resposta) => resposta);
      await dormir(20);
      base.feito.demoraMs = 0;
      const [doSelo, doVizinho] = await Promise.all([api.inject('/inscricoes/1/comprovante'), vizinho]);
      assert.equal(doSelo.statusCode, 200);
      return { selo: doSelo.json().selo, vizinho: doVizinho };
    };
    const corrigida = await vizinhoDuranteOSelo();
    assert.equal(corrigida.vizinho.statusCode, 200);

    await ligar('laco');
    const comDefeito = await vizinhoDuranteOSelo();
    assert.equal(comDefeito.vizinho.statusCode, 503);
    assert.deepEqual(comDefeito.vizinho.json(), ERRO_GENERICO);
    assert.equal(comDefeito.selo, corrigida.selo, 'a conta é a mesma');
  });

  it('fornecedor: sem tempo limite a inscrição falha, e a corrigida grava com o chip pendente', async () => {
    const inscrever = () => api.inject({ method: 'POST', url: '/inscricoes', payload: INSCRICAO });
    assert.match((await inscrever()).json().chip, /^F\d{5}$/);

    await atrasarFornecedor(1500);
    const corrigida = await inscrever();
    assert.equal(corrigida.statusCode, 201);
    assert.equal(corrigida.json().chip, 'pendente');

    await ligar('fornecedor');
    const comDefeito = await inscrever();
    assert.equal(comDefeito.statusCode, 503);
    assert.deepEqual(comDefeito.json(), ERRO_GENERICO);

    await atrasarFornecedor(0);
    await recomecar('fornecedor');
    const sobras = await base.banco('inscricoes').whereLike('apelido', 'Carga %');
    assert.equal(sobras.length, 0, 'recomeçar apaga as inscrições da carga');
  });

  it('erro de quem chama vem explicado, e só o erro da API vem sem pista', async () => {
    const semApelido = await api.inject({ method: 'POST', url: '/inscricoes', payload: { ...INSCRICAO, apelido: '' } });
    assert.equal(semApelido.statusCode, 400);
    assert.match(semApelido.json().erro, /apelido/);
    assert.equal((await api.inject({ method: 'POST', url: '/defeitos/inexistente/ligar' })).statusCode, 400);
    assert.equal((await api.inject('/inscricoes/99999/comprovante')).statusCode, 404);
  });
});
