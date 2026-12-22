import type { Knex } from 'knex';
import { medir } from '../medir.ts';

/** Com defeito: uma consulta para a lista e mais uma para cada inscrito. */
export function montarLargada(banco: Knex, corrida: number) {
  return medir('montar largada', async () => {
    const inscritos = await banco('inscricoes').where({ corrida_id: corrida }).orderBy('segundos_por_km');
    const fila = [];
    for (const inscrito of inscritos) {
      const equipe = await banco('equipes').where({ id: inscrito.equipe_id }).first();
      fila.push({ apelido: inscrito.apelido, equipe: equipe.nome });
    }
    return fila;
  });
}

/** Corrigida: a mesma lista em uma consulta só. */
export function montarLargadaCorrigida(banco: Knex, corrida: number) {
  return medir('montar largada', async () =>
    banco('inscricoes')
      .join('equipes', 'equipes.id', 'inscricoes.equipe_id')
      .where({ corrida_id: corrida })
      .orderBy('segundos_por_km')
      .select('inscricoes.apelido', 'equipes.nome as equipe'),
  );
}
