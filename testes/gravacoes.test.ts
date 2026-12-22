import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import { DEFEITOS } from '../api/defeitos.ts';
import { avaliar, type Resultado } from '../investigacao/avaliar.ts';
import { linhasDaFuncao, CASOS } from '../investigacao/casos.ts';
import { arquivoDaColeta, VERSOES } from '../investigacao/coletar.ts';
import { estaNaTelemetria } from '../investigacao/conferir.ts';
import { type Faixa, montarFaixa } from '../investigacao/faixa.ts';
import { lerColeta, repetir } from '../investigacao/mcp.ts';
import { escreverRelatorios } from '../investigacao/relatorios.ts';

describe('demonstração gravada', { timeout: 60_000 }, () => {
  let resultados: Resultado[];
  before(async () => {
    resultados = await avaliar('prova');
  }, { timeout: 60_000 });

  it('as oito investigações repetem do começo ao fim, sem modelo e sem pilha', () => {
    assert.equal(resultados.length, 8);
    for (const { passos } of resultados) assert.ok(['laudo', 'desistencia'].includes(passos.at(-1)!.tipo));
  });

  it('toda evidência lida está, letra por letra, na resposta do MCP', () => {
    for (const { defeito, versao, passos } of resultados) {
      const { respostas } = lerColeta(arquivoDaColeta('prova', defeito, versao));
      for (const passo of passos) {
        if (passo.tipo !== 'consulta') continue;
        for (const evidencia of passo.evidencias) assert.ok(estaNaTelemetria(evidencia, respostas), `${defeito} ${versao} ${evidencia.id}`);
      }
    }
  });

  it('cada defeito aparece na telemetria e some na versão corrigida', async () => {
    for (const defeito of DEFEITOS) {
      const [quebrada, corrigida] = await Promise.all(VERSOES.map((versao) => {
        const coleta = lerColeta(arquivoDaColeta('prova', defeito, versao));
        return montarFaixa(repetir(coleta), coleta.janela);
      }));
      // O fornecedor sem limite não gera erro: a inscrição termina, mas espera por ele.
      const sofreu = (faixa: Faixa) => faixa.pedidos.comErro > 0 || faixa.rastros.some(({ duracaoMs }) => duracaoMs > 4000);
      assert.equal(sofreu(quebrada!), true, defeito);
      assert.equal(sofreu(corrigida!), false, defeito);
    }
  });

  it('a telemetria gravada aponta para as linhas do código de hoje', () => {
    for (const defeito of DEFEITOS) {
      const texto = readFileSync(arquivoDaColeta('prova', defeito, 'com-defeito'), 'utf8');
      const { arquivo, funcao } = CASOS[defeito];
      const { primeira, ultima } = linhasDaFuncao(arquivo, funcao);
      const linhas = [...texto.matchAll(new RegExp(`${arquivo}[^{}]{0,80}?code\\.line\\.number\\D{1,8}(\\d+)`, 'g'))].map(([, linha]) => Number(linha));
      assert.ok(linhas.some((linha) => linha >= primeira && linha <= ultima), `${arquivo}: rode "npm run coletar" e "npm run gravar" de novo`);
    }
  });

  it('nada do que o investigador leu conta qual defeito está ligado', () => {
    const lidas = resultados.flatMap(({ passos }) => passos.flatMap((passo) => (passo.tipo === 'consulta' ? passo.evidencias : [])));
    assert.ok(lidas.length > 100);
    for (const { resumo } of lidas) assert.ok(!/defeito|corrigida/i.test(resumo), resumo);
  });

  it('a telemetria gravada não registra as rotas de controle e não tem nada pessoal', () => {
    for (const nome of readdirSync('dados', { recursive: true, encoding: 'utf8' }).filter((nome) => nome.endsWith('.json') && !nome.endsWith('modelo.json'))) {
      // As gravações de 22/12/2026 são de antes de a API deixar de publicar o nome da função no rastro cru.
      const texto = readFileSync(`dados/${nome}`, 'utf8').replace(/code\.function\.name\\":\\"\w+/g, '');
      for (const proibido of [/defeito|corrigida|recomecar|\/atraso/i, /[A-Z]:\\+Users|\/Users\/|\/home\/(?!node)/i]) assert.equal(texto.match(proibido)?.[0], undefined, nome);
    }
  });

  it('os relatórios publicados são os que as gravações produzem', async () => {
    for (const [nome, texto] of Object.entries(await escreverRelatorios())) assert.equal(readFileSync(`relatorios/${nome}`, 'utf8'), texto, `${nome}: rode "npm run relatorios"`);
  });
});
