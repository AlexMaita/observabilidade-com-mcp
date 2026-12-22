import { z } from 'zod';

/** Causas que o laudo aceita. Só as quatro primeiras existem no projeto. As outras estão aqui para o modelo poder errar. */
export const CAUSAS = {
  conexoes_nao_devolvidas: 'uma rota pega conexões com o banco e não devolve, e o pool acaba',
  consulta_por_item: 'a mesma consulta se repete muitas vezes dentro de um pedido, uma para cada item',
  laco_de_eventos_parado: 'uma conta pesada, fora de consultas e chamadas externas, atrasa o laço de eventos e para as outras rotas',
  servico_externo_sem_limite: 'a chamada a um serviço de fora leva segundos, porque não tem tempo limite',
  consulta_sem_indice: 'uma consulta feita uma vez só leva quase todo o tempo do pedido',
  memoria_esgotada: 'o processo ficou sem memória',
  banco_fora_do_ar: 'o banco não responde a ninguém',
  dado_invalido: 'o pedido chega com dado errado',
  sem_problema: 'todas as rotas estão dentro da meta e todos os recursos estão normais',
} as const;
export type Causa = keyof typeof CAUSAS;

/** O que o modelo entrega. Rota, arquivo e linha ficam de fora: ele erra ao copiar, e o rastro citado já os traz. */
export const ESQUEMA_DO_LAUDO = z.object({
  explicacao: z.string().min(1).describe('duas ou três frases ligando a métrica, o registro e o rastro'),
  causa: z.enum(Object.keys(CAUSAS) as [Causa, ...Causa[]]),
  metrica: z.string().describe('número da métrica que prova a causa, um só, como M1'),
  log: z.string().describe('número do registro de erro, como L1, ou vazio'),
  rastro: z.string().describe('número do rastro que passa pelo código culpado, como R1, ou vazio'),
  correcao: z.string().describe('o que mudar no código, ou vazio'),
});
export type LaudoDoModelo = z.infer<typeof ESQUEMA_DO_LAUDO>;

export interface Laudo extends LaudoDoModelo {
  rota: string;
  arquivo: string;
  linha: number;
}
