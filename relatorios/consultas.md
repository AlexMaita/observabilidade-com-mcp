# Consulta por inscrito

Reclamação: a ordem de largada da corrida grande não abre. A das pequenas abre.

Resposta certa: a mesma consulta se repete muitas vezes dentro de um pedido, uma para cada item. Fica em `api/rotas/largada.ts`, função `montarLargada`.

## Com o defeito ligado

**Resultado: lugar certo, causa errada.**

Causa no laudo: uma consulta feita uma vez só leva quase todo o tempo do pedido.

> A rota /corridas/:id/largada tem erros 503 com timeout de 600 ms, ocorrendo em pedidos lentos com duração acima da meta. O rastro R1 mostra que a consulta ao banco 'select * from "equipes" where "id" = $1 limit $2' é executada 1200 vezes, com duração total de 0,99 s, o que indica uma consulta repetida sem índice, causando lentidão. O erro ocorre após a execução dessa consulta, mesmo que o laço de eventos e conexões com o banco estejam normais.

- Rota: `/corridas/:id/largada`
- Código: `api/rotas/largada.ts:6`
- Correção sugerida: Adicionar um índice na coluna "id" da tabela "equipes".

| Evidência citada | O que ela mostra |
| --- | --- |
| M3 | /corridas/:id/largada: 73 pedidos, 53 com erro 503. Duração (95%): 0,04 s no começo, pico de 0,7 s, meta de 0,6 s. Erros desde 23 s. FORA DA META |
| L1 | /corridas/:id/largada: "Request timed out after 600 ms on route '/corridas/:id/largada'" (10 dos 10 primeiros registros de erro, entre 21 e 30 s). A pilha não passa pelo nosso código |
| R1 | GET /corridas/:id/largada: 55 lentos ou com erro (55 com erro) entre 20 e 74 s, o maior com 2,86 s. Trecho medido: "montar largada" em api/rotas/largada.ts:6, 1,25 s |

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7, M8, M9
3. Leu os registros de erro (`/corridas/:id/largada`). L1
4. Procurou rastros lentos ou com erro. R1, R2
5. Abriu um rastro (`R1`). T1, T2, T3, T4, T5
6. Abriu um rastro (`R2`). T6, T7, T8, T9
7. Entregou o laudo, e a conferência aceitou.

Gasto: 13.788 tokens lidos, 350 escritos e 17 s de modelo.

## Com a versão corrigida, no mesmo roteiro de pedidos

**Resultado: certo.**

Causa no laudo: todas as rotas estão dentro da meta e todos os recursos estão normais.

> Todas as rotas estão dentro da meta de duração e os recursos do servidor estão normais. Nenhum erro ou atraso crítico foi detectado.

| Evidência citada | O que ela mostra |
| --- | --- |
| M1 | /corridas: 142 pedidos, nenhum com erro. Duração (95%): 0,1 s no começo, pico de 0,1 s, meta de 0,6 s. dentro da meta |

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7
3. Entregou o laudo, e a conferência aceitou.

Gasto: 4.560 tokens lidos, 115 escritos e 13 s de modelo.

Gerado por `npm run relatorios` a partir da telemetria e das respostas do `qwen3:4b-instruct` gravadas em 22/12/2026. Não edite à mão.
