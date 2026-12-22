import { z } from 'zod';

const ambiente = z.object({
  PORTA_DA_API: z.coerce.number().int().default(4274),
  ENDERECO_DA_API: z.string().default('127.0.0.1'),
  BANCO_URL: z.string().min(1, 'preencha BANCO_URL com o endereço do PostgreSQL'),
  FORNECEDOR_URL: z.url().default('http://127.0.0.1:4279'),
});

export function lerConfiguracao(env: NodeJS.ProcessEnv) {
  const lido = ambiente.safeParse(env);
  if (!lido.success) throw new Error(`Configuração inválida: ${z.prettifyError(lido.error)}`);
  return lido.data;
}

/** Limites da API. O pool é pequeno de propósito: esgotar quatro conexões leva quatro pedidos. */
export const LIMITES = {
  conexoes: 4,
  esperaPorConexaoMs: 400,
  prazoDoPedidoMs: 600,
  /** O comprovante é demorado mesmo quando está certo, então tem prazo próprio. */
  prazoDoComprovanteMs: 5000,
  prazoDoFornecedorMs: 250,
};
