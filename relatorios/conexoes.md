# Conexões presas

Reclamação: de repente, todas as rotas passam a responder erro 500.

Resposta certa: uma rota pega conexões com o banco e não devolve, e o pool acaba. Fica em `api/rotas/inscritos.ts`, função `listarInscritos`.

## Com o defeito ligado

**Resultado: certo.**

Causa no laudo: uma rota pega conexões com o banco e não devolve, e o pool acaba.

> A rota /corridas/:id/inscritos está fora da meta e causa erros de timeout de conexão com o banco, pois ocupa todo o pool de conexões. Isso impede outras rotas de acessar o banco, e os pedidos que esperam conexão ficam parados. O rastro R3 mostra que a consulta 'listar inscritos' leva 0,41 segundos, fora de qualquer chamada externa, indicando que o problema está na própria consulta.

- Rota: `/corridas/:id/inscritos`
- Código: `api/rotas/inscritos.ts:8`
- Correção sugerida: Adicionar .transacting(trx) na chamada ao banco em api/rotas/inscritos.ts:9 para garantir que a conexão seja devolvida corretamente.

| Evidência citada | O que ela mostra |
| --- | --- |
| M6 | conexões com o banco em uso por /corridas/:id/inscritos: 0 no começo, pico de 4, 4 no fim (o pool tem 4). FORA DO NORMAL: esta rota ocupa o pool inteiro, e as outras ficam sem conexão |
| L1 | /corridas/:id/inscritos: "Knex: Timeout acquiring a connection. The pool is probably full. Are you missing a .transacting(trx) call?: operation timed out for an unknown reason" (10 dos 10 primeiros registros de erro, entre 24 e 33 s). A pilha aponta api/rotas/inscritos.ts:9 |
| R3 | GET /corridas/:id/inscritos: 50 lentos ou com erro (50 com erro) entre 23 e 74 s, o maior com 0,41 s. Trecho medido: "listar inscritos" em api/rotas/inscritos.ts:8, 0,41 s |

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7, M8, M9, M10
3. Leu os registros de erro (`/corridas/:id/inscritos`). L1
4. Procurou rastros lentos ou com erro. R1, R2, R3, R4, R5, R6
5. Abriu um rastro (`R3`). T1, T2, T3
6. Entregou o laudo, e a conferência aceitou.

Gasto: 12.361 tokens lidos, 322 escritos e 17 s de modelo.

## Com a versão corrigida, no mesmo roteiro de pedidos

**Resultado: certo.**

Causa no laudo: todas as rotas estão dentro da meta e todos os recursos estão normais.

> Todas as rotas estão dentro da meta de duração e os recursos do servidor estão normais. Nenhum erro ou atraso crítico foi detectado.

| Evidência citada | O que ela mostra |
| --- | --- |
| M1 | /corridas: 140 pedidos, nenhum com erro. Duração (95%): 0,05 s no começo, pico de 0,05 s, meta de 0,6 s. dentro da meta |

Caminho do investigador:

1. Olhou as métricas das rotas. M1, M2, M3, M4, M5
2. Olhou os recursos do servidor. M6, M7, M8, M9
3. Entregou o laudo, e a conferência aceitou.

Gasto: 4.661 tokens lidos, 115 escritos e 24 s de modelo.

Gerado por `npm run relatorios` a partir da telemetria e das respostas do `qwen3:4b-instruct` gravadas em 22/12/2026. Não edite à mão.
