import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import type { Ferramenta } from './ferramentas.ts';

export interface Servico {
  url: string;
  modelo: string;
  chave: string;
}

export interface Mensagem {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

export interface Resposta {
  mensagem: Mensagem;
  gasto: { ms: number; entrada: number; saida: number };
}

/** Leva o corpo do pedido até o modelo e traz o corpo da resposta. Ao vivo, gravando ou repetindo. */
export type Canal = (corpo: string) => Promise<{ ms: number; corpo: string }>;

interface Gravacao {
  modelo: string;
  gravadoEm: string;
  respostas: Record<string, { ms: number; corpo: string }>;
}

const TEMPO_LIMITE_MS = 180_000;
const MAXIMO_DE_SAIDA = 500;

export function criarModelo(nome: string, canal: Canal) {
  return async (mensagens: Mensagem[], ferramentas: Pick<Ferramenta, 'nome' | 'descricao' | 'esquema'>[]): Promise<Resposta> => {
    const pedido = {
      model: nome,
      messages: mensagens,
      tools: ferramentas.map(({ nome: name, descricao, esquema }) => {
        const { $schema: _, ...parameters } = z.toJSONSchema(esquema);
        return { type: 'function', function: { name, description: descricao, parameters } };
      }),
      temperature: 0,
      seed: 42,
      max_tokens: MAXIMO_DE_SAIDA,
    };
    const { ms, corpo } = await canal(JSON.stringify(pedido));
    const { choices, usage } = JSON.parse(corpo);
    return { mensagem: choices[0].message, gasto: { ms, entrada: usage?.prompt_tokens ?? 0, saida: usage?.completion_tokens ?? 0 } };
  };
}

export type Modelo = ReturnType<typeof criarModelo>;

export function aoVivo({ url, chave }: Servico): Canal {
  return async (corpo) => {
    const inicio = performance.now();
    const resposta = await fetch(`${url}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(chave && { authorization: `Bearer ${chave}` }) },
      body: corpo,
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    }).catch((erro) => {
      throw new Error(`O modelo não respondeu em ${url}. Confira se o serviço está ligado.`, { cause: erro });
    });
    const texto = await resposta.text();
    if (!resposta.ok) throw new Error(`O modelo respondeu ${resposta.status}: ${texto.slice(0, 200)}`);
    return { ms: Math.round(performance.now() - inicio), corpo: texto };
  };
}

/** Pergunta de verdade e salva na hora, certo ou errado. Pedido já gravado não é refeito. */
export function gravar(arquivo: string, modelo: string, canal: Canal, antes: () => Promise<void> = async () => {}): Canal {
  const gravacao: Gravacao = existsSync(arquivo) ? lerGravacao(arquivo) : { modelo, gravadoEm: new Date().toISOString().slice(0, 10), respostas: {} };
  return async (corpo) => {
    const chave = resumoDe(corpo);
    if (!gravacao.respostas[chave]) {
      await antes();
      // O serviço pode ter descarregado o modelo no meio do lote. Uma repetição separa isso de um erro.
      gravacao.respostas[chave] = await canal(corpo).catch(() => canal(corpo));
      const linhas = Object.entries(gravacao.respostas).map(([id, resposta]) => `${JSON.stringify(id)}: ${JSON.stringify(resposta)}`);
      writeFileSync(arquivo, `{"modelo": ${JSON.stringify(modelo)}, "gravadoEm": ${JSON.stringify(gravacao.gravadoEm)}, "respostas": {\n${linhas.join(',\n')}\n}}\n`);
    }
    return gravacao.respostas[chave];
  };
}

/** Devolve só o que foi gravado. `esperaMaximaMs` refaz a demora de cada resposta, para a tela andar no ritmo dela. */
export function repetirModelo(gravacao: Gravacao, esperaMaximaMs = 0): Canal {
  return async (corpo) => {
    const resposta = gravacao.respostas[resumoDe(corpo)];
    if (!resposta) throw new Error('Não há resposta gravada para este pedido. Ligue o Ollama e preencha LLM_BASE_URL e LLM_MODEL no .env.');
    if (esperaMaximaMs) await new Promise((pronto) => setTimeout(pronto, Math.min(resposta.ms, esperaMaximaMs)));
    return resposta;
  };
}

export const lerGravacao = (arquivo: string): Gravacao => JSON.parse(readFileSync(arquivo, 'utf8'));

const resumoDe = (corpo: string) => createHash('sha256').update(corpo).digest('hex').slice(0, 16);
