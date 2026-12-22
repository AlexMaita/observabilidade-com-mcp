import type { Knex } from 'knex';
import { gerarSelo, gerarSeloCorrigida } from './rotas/comprovante.ts';
import { reservarChip, reservarChipCorrigida } from './rotas/inscricao.ts';
import { devolverEsquecidas, listarInscritos, listarInscritosCorrigida } from './rotas/inscritos.ts';
import { montarLargada, montarLargadaCorrigida } from './rotas/largada.ts';

export const DEFEITOS = ['conexoes', 'consultas', 'laco', 'fornecedor'] as const;
export type Defeito = (typeof DEFEITOS)[number];

/** Guarda quais defeitos estão ligados e entrega às rotas a versão da vez. Todos começam desligados. */
export function criarDefeitos(banco: Knex) {
  const ligados = new Set<Defeito>();
  const versao = <T>(defeito: Defeito, comDefeito: T, corrigida: T): T => (ligados.has(defeito) ? comDefeito : corrigida);

  // Só dois defeitos deixam sobra. Nos outros, recomeçar é voltar para a versão corrigida.
  const limpar: Partial<Record<Defeito, () => Promise<unknown>>> = {
    conexoes: () => devolverEsquecidas(banco),
    fornecedor: () => banco('inscricoes').whereLike('apelido', 'Carga %').delete(),
  };

  return {
    listarInscritos: () => versao('conexoes', listarInscritos, listarInscritosCorrigida),
    montarLargada: () => versao('consultas', montarLargada, montarLargadaCorrigida),
    gerarSelo: () => versao('laco', gerarSelo, gerarSeloCorrigida),
    reservarChip: () => versao('fornecedor', reservarChip, reservarChipCorrigida),

    situacao: () => Object.fromEntries(DEFEITOS.map((nome) => [nome, ligados.has(nome) ? 'ligado' : 'desligado'])),
    ligar: (nome: Defeito) => void ligados.add(nome),
    async recomecar(nome: Defeito) {
      ligados.delete(nome);
      await limpar[nome]?.();
    },
  };
}
