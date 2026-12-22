import { mkdirSync } from 'node:fs';
import { setTimeout as dormir } from 'node:timers/promises';
import { DEFEITOS, type Defeito } from '../api/defeitos.ts';
import { type Janela, rodarCarga, type Versao } from '../carga/carga.ts';
import { abrirCaderno } from './caderno.ts';
import { contarRegistros, ROTAS } from './consultas.ts';
import { criarFerramentas } from './ferramentas.ts';
import { type Coleta, type Consultar, conectar, guardar, salvarColeta } from './mcp.ts';

export const VERSOES: Versao[] = ['com-defeito', 'corrigida'];
export const arquivoDaColeta = (rodada: string, defeito: Defeito, versao: Versao) => `dados/${rodada}/${defeito}-${versao}.json`;

const ENDERECOS = { api: process.env.API_URL ?? 'http://127.0.0.1:4274', fornecedor: process.env.FORNECEDOR_URL ?? 'http://127.0.0.1:4279' };
const INGESTAO_MS = 10_000;
const DESCANSO_MS = 20_000;

/** Roda a carga de um caso contra a API ligada e espera a telemetria chegar aos três bancos. */
export async function provocar(defeito: Defeito, versao: Versao, semente: number, avisar?: (texto: string) => void): Promise<Janela> {
  await esperarApi();
  const { janela } = await rodarCarga({ ...ENDERECOS, defeito, versao, semente, avisar });
  await dormir(INGESTAO_MS);
  return janela;
}

/**
 * Faz pelo MCP todas as consultas que o investigador pode fazer nesta janela. As ferramentas dele têm um
 * conjunto fechado de argumentos, então a gravação cobre qualquer caminho que o modelo escolher depois.
 */
export async function coletarTudo(consultar: Consultar, janela: Janela): Promise<Coleta> {
  const coleta: Coleta = { janela, respostas: {} };
  const guardando = guardar(consultar, coleta);
  const ferramentas = new Map(criarFerramentas(guardando, janela, abrirCaderno()).map((uma) => [uma.nome, uma.usar]));
  await ferramentas.get('ver_rotas')!({});
  await ferramentas.get('ver_recursos')!({});
  for (const rota of ROTAS) await ferramentas.get('ler_erros')!({ rota });
  for (const { id } of await ferramentas.get('listar_rastros')!({})) await ferramentas.get('abrir_rastro')!({ rastro: id });
  await contarRegistros(guardando, janela);
  return coleta;
}

async function esperarApi(): Promise<void> {
  for (let tentativa = 0; tentativa < 30; tentativa++) {
    if (await fetch(`${ENDERECOS.api}/saude`).then((r) => r.ok, () => false)) return;
    await dormir(1000);
  }
  throw new Error(`A API não respondeu em ${ENDERECOS.api}. Ligue a pilha com "npm run pilha".`);
}

// npm run coletar -- <rodada> <semente> [defeito]
if (import.meta.main) {
  const [rodada = 'prova', semente = '1', so] = process.argv.slice(2);
  mkdirSync(`dados/${rodada}`, { recursive: true });
  const { consultar, fechar } = await conectar(process.env.MCP_URL || 'http://127.0.0.1:4273/mcp');
  for (const [i, defeito] of DEFEITOS.entries()) {
    if (so && so !== defeito) continue;
    for (const [j, versao] of VERSOES.entries()) {
      const janela = await provocar(defeito, versao, Number(semente) * 100 + i * 10 + j);
      const coleta = await coletarTudo(consultar, janela);
      salvarColeta(arquivoDaColeta(rodada, defeito, versao), coleta);
      console.log(`${defeito} ${versao}: ${Object.keys(coleta.respostas).length} respostas do MCP gravadas`);
      // Um caso não pode aparecer no começo da janela do seguinte.
      await dormir(DESCANSO_MS);
    }
  }
  await fechar();
}
