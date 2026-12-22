import { LIMITES } from '../api/configuracao.ts';
import type { Rota } from './consultas.ts';

// O que a equipe combinou como normal. Sem isso, "1,2 s" não diz a ninguém se é muito.

/** Em quantos segundos 95% dos pedidos precisam terminar. O comprovante faz uma conta pesada e tem folga. */
export const metaDeDuracao = (rota: Rota): number => (rota === '/inscricoes/:id/comprovante' ? 3 : 0.6);

export const TAMANHO_DO_POOL = LIMITES.conexoes;
export const MAXIMO_DE_ATRASO_DO_LACO_S = 0.2;
