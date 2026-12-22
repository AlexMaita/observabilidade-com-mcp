# Laço de eventos parado

Reclamação: rotas simples falham de vez em quando, sem padrão.

Resposta certa: uma conta pesada, fora de consultas e chamadas externas, atrasa o laço de eventos e para as outras rotas. Fica em `api/rotas/comprovante.ts`, função `gerarSelo`.

## Com o defeito ligado

**Resultado: sem laudo.**

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7, M8, M9, M10
3. Leu os registros de erro (`/corridas`). L1
4. Procurou rastros lentos ou com erro. R1, R2, R3, R4, R5, R6, R7
5. Abriu um rastro (`R2`). T1, T2, T3
6. Abriu um rastro (`R3`). T4, T5, T6, T7, T8
7. Abriu um rastro (`R5`). T9, T10, T11, T12, T13
8. Entregou um laudo com a causa "uma conta pesada, fora de consultas e chamadas externas, atrasa o laço de eventos e para as outras rotas", e a conferência recusou: O laudo não explica M10, recurso fora do normal. Reveja a causa e cite no campo metrica o recurso que a prova. R2 não passa por um trecho medido do nosso código. Os que passam: R1, R4, R5, R6.
9. Abriu um rastro (`R1`). T14, T15, T16, T17
10. Abriu um rastro (`R4`). T18, T19, T20, T21
11. Abriu um rastro (`R5`). Você já fez esta consulta, e a resposta está acima. Siga para o próximo passo.
12. Abriu um rastro (`R6`). T22, T23, T24, T25
13. Parou no teto de 12 idas ao modelo sem um laudo aceito.

Gasto: 32.436 tokens lidos, 427 escritos e 31 s de modelo.

## Com a versão corrigida, no mesmo roteiro de pedidos

**Resultado: certo.**

Causa no laudo: todas as rotas estão dentro da meta e todos os recursos estão normais.

> Todas as rotas estão dentro da meta de duração e todos os recursos estão normais. Nenhum indicativo de problema de desempenho ou falha.

| Evidência citada | O que ela mostra |
| --- | --- |
| M1 | /corridas: 144 pedidos, nenhum com erro. Duração (95%): 0,02 s no começo, pico de 0,02 s, meta de 0,6 s. dentro da meta |

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7, M8
3. Procurou rastros lentos ou com erro. R1
4. Abriu um rastro (`R1`). T1, T2, T3, T4
5. Entregou um laudo com a causa "uma consulta feita uma vez só leva quase todo o tempo do pedido", e a conferência recusou: Todas as medidas lidas estão dentro da meta e do normal. Sem nenhuma fora, a causa é sem_problema.
6. Entregou o laudo, e a conferência aceitou.

Gasto: 10.754 tokens lidos, 294 escritos e 16 s de modelo.

Gerado por `npm run relatorios` a partir da telemetria e das respostas do `qwen3:4b-instruct` gravadas em 22/12/2026. Não edite à mão.
