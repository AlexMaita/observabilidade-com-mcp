# Fornecedor sem limite

Reclamação: a inscrição leva vários segundos para terminar. O resto do site funciona.

Resposta certa: a chamada a um serviço de fora leva segundos, porque não tem tempo limite. Fica em `api/rotas/inscricao.ts`, função `reservarChip`.

## Com o defeito ligado

**Resultado: certo.**

Causa no laudo: a chamada a um serviço de fora leva segundos, porque não tem tempo limite.

> A rota /inscricoes tem pedidos lentos devido a uma chamada externa ao fornecedor de chips que leva 5,04 segundos. O rastro R1 mostra que a chamada ao serviço externo demora quase todo o tempo do pedido.

- Rota: `/inscricoes`
- Código: `api/rotas/inscricao.ts:16`
- Correção sugerida: Adicionar um tempo limite de 2 segundos na chamada ao serviço externo de fornecedor de chips.

| Evidência citada | O que ela mostra |
| --- | --- |
| M4 | /inscricoes: 70 pedidos, nenhum com erro. Duração (95%): 0,05 s no começo, pico de 5,9 s, meta de 0,6 s. FORA DA META |
| R1 | POST /inscricoes: 55 lentos ou com erro (0 com erro) entre 20 e 74 s, o maior com 5,05 s. Trecho medido: "reservar chip" em api/rotas/inscricao.ts:16, 5,05 s |

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7
3. Leu os registros de erro (`/inscricoes`). Nada encontrado.
4. Procurou rastros lentos ou com erro. R1, R2
5. Abriu um rastro (`R1`). T1, T2, T3, T4, T5
6. Entregou o laudo, e a conferência aceitou.

Gasto: 10.431 tokens lidos, 245 escritos e 16 s de modelo.

## Com a versão corrigida, no mesmo roteiro de pedidos

**Resultado: certo.**

Causa no laudo: todas as rotas estão dentro da meta e todos os recursos estão normais.

> Todas as rotas estão dentro da meta de duração e todos os recursos estão normais. Nenhum erro ou atraso fora do esperado foi detectado. A API está funcionando dentro dos parâmetros aceitáveis.

| Evidência citada | O que ela mostra |
| --- | --- |
| M1 | /corridas: 150 pedidos, nenhum com erro. Duração (95%): 0,01 s no começo, pico de 0,02 s, meta de 0,6 s. dentro da meta |

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7
3. Leu os registros de erro (`/inscricoes`). Nada encontrado.
4. Procurou rastros lentos ou com erro. R1, R2
5. Abriu um rastro (`R1`). T1, T2, T3, T4, T5
6. Abriu um rastro (`R2`). T6, T7, T8, T9
7. Entregou um laudo com a causa "a chamada a um serviço de fora leva segundos, porque não tem tempo limite", e a conferência recusou: Todas as medidas lidas estão dentro da meta e do normal. Sem nenhuma fora, a causa é sem_problema.
8. Entregou o laudo, e a conferência aceitou.

Gasto: 15.804 tokens lidos, 412 escritos e 30 s de modelo.

Gerado por `npm run relatorios` a partir da telemetria e das respostas do `qwen3:4b-instruct` gravadas em 22/12/2026. Não edite à mão.
