import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { abrirCaderno } from '../investigacao/caderno.ts';
import { corrigir, linhasDaFuncao, CASOS } from '../investigacao/casos.ts';
import { conferir } from '../investigacao/conferir.ts';
import type { Laudo, LaudoDoModelo } from '../investigacao/laudo.ts';

const LUGAR = { arquivo: 'api/rotas/largada.ts', linha: 6 };
const RESPOSTAS = { metricas: '{"values":[[10,"0.7"]]}', rastros: '{"traceID":"abc","code.file.path":"api/rotas/largada.ts","code.line.number":6}' };
const RESPOSTAS_BOAS = [{ chamada: 'metricas', trecho: '[10,"0.7"]' }];

function montar({ foraDoNormal = true } = {}) {
  const caderno = abrirCaderno();
  const comum = { resumo: '', inicio: 0, fim: 1, rota: null };
  caderno.anotar('metrica', { ...comum, lugar: null, medida: 'duracao', foraDoNormal, prova: RESPOSTAS_BOAS });
  caderno.anotar('metrica', { ...comum, lugar: null, prova: [{ chamada: 'metricas', trecho: '[10,"0.9"]' }] });
  caderno.anotar('rastro', { ...comum, lugar: LUGAR, prova: [{ chamada: 'rastros', trecho: 'abc' }] });
  return caderno;
}
const LAUDO: LaudoDoModelo = { explicacao: 'M1 e R1, em api/rotas/largada.ts:6.', causa: 'consulta_por_item', metrica: 'M1', log: '', rastro: 'R1', correcao: '' };
const SEM_PROBLEMA: LaudoDoModelo = { ...LAUDO, causa: 'sem_problema', rastro: '', explicacao: 'Tudo normal.' };
const problemas = (mudanca: Partial<LaudoDoModelo>) => conferir({ ...LAUDO, ...mudanca }, montar(), RESPOSTAS);

describe('conferência do laudo', () => {
  it('aceita o laudo em que tudo veio da telemetria', () => assert.deepEqual(problemas({}), []));

  it('recusa evidência que está no caderno e não está na resposta do MCP', () => {
    assert.deepEqual(problemas({ metrica: 'M2' }), ['M2 não aparece na resposta do MCP.']);
  });

  it('recusa evidência que não existe, no campo ou no meio da explicação', () => {
    assert.match(problemas({ metrica: 'M8' })[0]!, /M8 não existe/);
    assert.deepEqual(problemas({ explicacao: 'Como mostra L4, a rota falha.' }), ['A explicação cita L4, que não existe.']);
  });

  it('recusa rastro no lugar da métrica', () => assert.match(problemas({ metrica: 'R1' })[0]!, /R1 é rastro, e o campo metrica pede métrica/));

  it('recusa arquivo inventado no texto, e rastro que não passa pelo nosso código', () => {
    assert.deepEqual(problemas({ correcao: 'Mudar largadas.ts:6.' }), ['O texto cita largadas.ts:6, que nenhuma evidência mostrou.']);
    const caderno = montar();
    caderno.anotar('rastro', { resumo: '', inicio: 0, fim: 1, rota: null, lugar: null, prova: [{ chamada: 'rastros', trecho: 'abc' }] });
    assert.match(conferir({ ...LAUDO, rastro: 'R2' }, caderno, RESPOSTAS)[0]!, /R2 não passa por um trecho medido do nosso código\. Os que passam: R1\./);
  });

  it('recusa laudo que deixa sem explicação um recurso fora do normal', () => {
    const caderno = montar();
    caderno.anotar('metrica', { resumo: '', inicio: 0, fim: 1, rota: null, lugar: null, prova: RESPOSTAS_BOAS, medida: 'conexoes', foraDoNormal: true });
    assert.match(conferir(LAUDO, caderno, RESPOSTAS)[0]!, /não explica M3/);
    assert.deepEqual(conferir({ ...LAUDO, metrica: 'M3' }, caderno, RESPOSTAS), []);
  });

  it('recusa laudo que contradiz as medidas, para um lado e para o outro', () => {
    assert.match(conferir(SEM_PROBLEMA, montar(), RESPOSTAS)[0]!, /M1 saiu do normal/);
    assert.deepEqual(conferir(SEM_PROBLEMA, montar({ foraDoNormal: false }), RESPOSTAS), []);
    assert.match(conferir(LAUDO, montar({ foraDoNormal: false }), RESPOSTAS)[0]!, /a causa é sem_problema/);
  });

  it('cobra a métrica sempre, e o rastro só quando há problema', () => {
    assert.match(problemas({ rastro: '' })[0]!, /Falta o rastro/);
    assert.deepEqual(conferir(SEM_PROBLEMA, montar({ foraDoNormal: false }), RESPOSTAS), []);
    assert.match(problemas({ metrica: '' })[0]!, /Falta a métrica/);
  });
});

describe('gabarito', () => {
  it('aponta funções que existem no código, com a corrigida ao lado', () => {
    for (const { arquivo, funcao } of Object.values(CASOS)) {
      for (const nome of [funcao, `${funcao}Corrigida`]) {
        const { primeira, ultima } = linhasDaFuncao(arquivo, nome);
        assert.ok(primeira > 0 && ultima > primeira, `${nome} em ${arquivo}`);
      }
    }
  });

  it('só dá certo com a causa e o lugar', () => {
    const CERTO: Laudo = { ...LAUDO, rota: '/corridas/:id/largada', ...LUGAR };
    assert.deepEqual(corrigir(CERTO, 'consultas', 'com-defeito'), { acertou: true, causaCerta: true, lugarCerto: true });
    assert.equal(corrigir({ ...CERTO, causa: 'consulta_sem_indice' }, 'consultas', 'com-defeito').acertou, false);
    assert.equal(corrigir({ ...CERTO, linha: 60 }, 'consultas', 'com-defeito').lugarCerto, false);
    assert.equal(corrigir(CERTO, 'consultas', 'corrigida').acertou, false);
    assert.equal(corrigir(null, 'consultas', 'com-defeito').acertou, false);
  });
});
