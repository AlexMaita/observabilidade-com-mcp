import type { Knex } from 'knex';
import { LIMITES } from '../configuracao.ts';
import { medir } from '../medir.ts';

export interface NovaInscricao {
  corrida_id: number;
  equipe_id: number;
  apelido: string;
  segundos_por_km: number;
}

type Reservar = (fornecedor: string, apelido: string) => Promise<string | null>;

/** Com defeito: espera o fornecedor pelo tempo que ele quiser levar. */
export const reservarChip: Reservar = (fornecedor, apelido) =>
  medir('reservar chip', async () => pedirChip(fornecedor, apelido));

/** Corrigida: desiste em 250 ms, e a inscrição segue com o chip pendente. */
export const reservarChipCorrigida: Reservar = (fornecedor, apelido) =>
  medir('reservar chip', async () => {
    try {
      return await pedirChip(fornecedor, apelido, AbortSignal.timeout(LIMITES.prazoDoFornecedorMs));
    } catch {
      return null;
    }
  });

async function pedirChip(fornecedor: string, apelido: string, signal?: AbortSignal): Promise<string> {
  const resposta = await fetch(`${fornecedor}/chips`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ apelido }),
    signal,
  });
  if (!resposta.ok) throw new Error(`O fornecedor de chips respondeu ${resposta.status}.`);
  return ((await resposta.json()) as { chip: string }).chip;
}

export async function inscrever(banco: Knex, nova: NovaInscricao, chip: string | null) {
  const [gravada] = await banco('inscricoes').insert({ ...nova, chip }).returning(['id', 'chip']);
  return { id: gravada.id as number, chip: gravada.chip ?? 'pendente' };
}
