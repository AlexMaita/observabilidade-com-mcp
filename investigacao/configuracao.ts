import { z } from 'zod';
import type { Servico } from './modelo.ts';

const ambiente = z.object({
  PORTA_DA_TELA: z.coerce.number().int().min(1).max(65535).default(4271),
  LLM_BASE_URL: z.union([z.literal(''), z.url()]).default(''),
  LLM_MODEL: z.string().default(''),
  LLM_API_KEY: z.string().default(''),
  MCP_URL: z.union([z.literal(''), z.url()]).default(''),
});

function ler(env: NodeJS.ProcessEnv) {
  const lido = ambiente.safeParse(env);
  if (!lido.success) throw new Error(`Configuração inválida no .env: ${z.prettifyError(lido.error)}`);
  return lido.data;
}

/** O serviço do modelo, ou null quando a demonstração usa as respostas gravadas. */
export function lerServico(env: NodeJS.ProcessEnv): Servico | null {
  const { LLM_BASE_URL: url, LLM_MODEL: modelo, LLM_API_KEY: chave } = ler(env);
  if (!url && !modelo) return null;
  if (!url || !modelo) throw new Error('Preencha LLM_BASE_URL e LLM_MODEL juntos no .env, ou deixe os dois vazios.');
  return { url: url.replace(/\/$/, ''), modelo, chave };
}

export const lerPorta = (env: NodeJS.ProcessEnv): number => ler(env).PORTA_DA_TELA;

/** O endereço do MCP do Grafana, ou null quando a demonstração usa a telemetria gravada. */
export const lerMcp = (env: NodeJS.ProcessEnv): string | null => ler(env).MCP_URL || null;
