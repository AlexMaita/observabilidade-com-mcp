import { isAbsolute, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCallSites } from 'node:util';
import { SpanStatusCode, trace } from '@opentelemetry/api';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const rastreador = trace.getTracer('passo-largo');

/**
 * Abre um span em volta da tarefa e anota o arquivo e a linha de quem chamou.
 * É assim que um pedido lento, que não gera erro nem pilha, também aponta para o código.
 * O nome da função fica de fora: "gerarSeloCorrigida" entregaria qual das duas tem o defeito.
 */
export function medir<T>(nome: string, tarefa: () => Promise<T>): Promise<T> {
  const [, quemChamou] = getCallSites(2);
  const lugar = quemChamou && {
    'code.file.path': caminhoNoProjeto(quemChamou.scriptName),
    'code.line.number': quemChamou.lineNumber,
  };
  return rastreador.startActiveSpan(nome, { attributes: lugar }, async (span) => {
    try {
      return await tarefa();
    } catch (erro) {
      span.recordException(erro as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (erro as Error).message });
      throw erro;
    } finally {
      span.end();
    }
  });
}

function caminhoNoProjeto(arquivo: string): string {
  const caminho = arquivo.startsWith('file:') ? fileURLToPath(arquivo) : arquivo;
  return (isAbsolute(caminho) ? relative(RAIZ, caminho) : caminho).replaceAll('\\', '/');
}
