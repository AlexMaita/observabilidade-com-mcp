import { pbkdf2, pbkdf2Sync } from 'node:crypto';
import { promisify } from 'node:util';
import { medir } from '../medir.ts';

const SAL = 'selo-do-clube-passo-largo';
const emThread = promisify(pbkdf2);

/** Com defeito: a conta roda no laço de eventos, e ninguém mais é atendido até ela acabar. */
export function gerarSelo(texto: string, voltas: number) {
  return medir('gerar selo', async () => pbkdf2Sync(texto, SAL, voltas, 16, 'sha512').toString('hex'));
}

/** Corrigida: a mesma conta em outra thread, com o laço livre. */
export function gerarSeloCorrigida(texto: string, voltas: number) {
  return medir('gerar selo', async () => (await emThread(texto, SAL, voltas, 16, 'sha512')).toString('hex'));
}

/** Quantas voltas levam perto de `ms` neste computador. Sem isso, o defeito some em máquina rápida. */
export function voltasPara(ms: number): number {
  const amostra = 100_000;
  const tempos = Array.from({ length: 4 }, () => {
    const inicio = performance.now();
    pbkdf2Sync('amostra', SAL, amostra, 16, 'sha512');
    return performance.now() - inicio;
  });
  // A mais rápida é a que menos sofreu com o resto do computador.
  return Math.round((amostra * ms) / Math.min(...tempos));
}
