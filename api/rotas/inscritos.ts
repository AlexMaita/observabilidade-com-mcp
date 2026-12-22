import type { Knex } from 'knex';
import { medir } from '../medir.ts';

const esquecidas = new Set<object>();

/** Com defeito: pega uma conexão do pool e nunca devolve. */
export function listarInscritos(banco: Knex, corrida: number) {
  return medir('listar inscritos', async () => {
    const conexao = await banco.client.acquireConnection();
    esquecidas.add(conexao);
    return consultar(banco, corrida, conexao);
  });
}

/** Corrigida: a conexão volta para o pool mesmo quando a consulta falha. */
export function listarInscritosCorrigida(banco: Knex, corrida: number) {
  return medir('listar inscritos', async () => {
    const conexao = await banco.client.acquireConnection();
    try {
      return await consultar(banco, corrida, conexao);
    } finally {
      await banco.client.releaseConnection(conexao);
    }
  });
}

/** O total e a página saem da mesma conexão, e por isso a rota pega uma à mão. */
async function consultar(banco: Knex, corrida: number, conexao: object) {
  const total = await banco('inscricoes').connection(conexao).where({ corrida_id: corrida }).count({ quantos: '*' }).first();
  const pagina = await banco('inscricoes').connection(conexao).where({ corrida_id: corrida }).orderBy('id').limit(10).select('id', 'apelido', 'chip');
  return { total: Number(total?.quantos), pagina };
}

export async function devolverEsquecidas(banco: Knex): Promise<void> {
  for (const conexao of esquecidas) await banco.client.releaseConnection(conexao);
  esquecidas.clear();
}
