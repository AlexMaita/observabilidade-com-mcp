import { setImmediate as proximaVolta, setTimeout as dormir } from 'node:timers/promises';
import { PGlite } from '@electric-sql/pglite';
import knex, { type Knex } from 'knex';
// @ts-expect-error o Knex não publica os tipos dos dialetos
import DialetoPostgres from 'knex/lib/dialects/postgres/index.js';
import { opcoesDoPool, prepararBanco } from '../../api/banco.ts';

type Resposta = (erro: Error | null, resultado?: object) => void;

/**
 * PostgreSQL dentro do processo (PGlite) com o pool do Knex por cima. Todas as conexões do pool
 * levam ao mesmo PGlite, então esgotar o pool acontece igual ao banco de verdade.
 */
export async function abrirBancoDeTeste() {
  const pglite = await PGlite.create();
  const feito = { consultas: 0, demoraMs: 0 };

  class Conexao {
    on() {}
    async connect() {}
    end(pronto: () => void) {
      pronto();
    }
    async query(pedido: string | { text: string; values: unknown[] }, responder: Resposta) {
      const { text, values } = typeof pedido === 'string' ? { text: pedido, values: [] } : pedido;
      try {
        feito.consultas++;
        if (feito.demoraMs) await dormir(feito.demoraMs);
        const { rows, affectedRows } = await pglite.query(text, values);
        // Pela rede, a resposta só chega na volta seguinte do laço, depois dos temporizadores vencidos.
        await proximaVolta();
        responder(null, { rows, rowCount: affectedRows, command: text.trim().split(' ')[0]!.toUpperCase() });
      } catch (erro) {
        responder(erro as Error);
      }
    }
  }

  class ClientePglite extends DialetoPostgres {
    _driver() {
      return { Client: Conexao };
    }
  }

  const banco: Knex = knex({ client: ClientePglite as unknown as typeof Knex.Client, connection: {}, ...opcoesDoPool });
  await prepararBanco(banco);
  return { banco, feito, fechar: () => banco.destroy().then(() => pglite.close()) };
}
