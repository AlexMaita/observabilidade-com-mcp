# Relatórios de diagnóstico

6 de 8 investigações certas. Uma investigação só conta como certa se a causa e a função do código estiverem certas ou, na versão corrigida, se o laudo disser que não há problema.

| Caso | Versão | Causa no laudo | Lugar no laudo | Resultado | Laudos recusados |
| --- | --- | --- | --- | --- | --- |
| [Conexões presas](conexoes.md) | com defeito | uma rota pega conexões com o banco e não devolve, e o pool acaba | `api/rotas/inscritos.ts:8` | certo | 0 |
| [Consulta por inscrito](consultas.md) | com defeito | uma consulta feita uma vez só leva quase todo o tempo do pedido | `api/rotas/largada.ts:6` | lugar certo, causa errada | 0 |
| [Laço de eventos parado](laco.md) | com defeito |  |  | sem laudo | 1 |
| [Fornecedor sem limite](fornecedor.md) | com defeito | a chamada a um serviço de fora leva segundos, porque não tem tempo limite | `api/rotas/inscricao.ts:16` | certo | 0 |
| [Conexões presas](conexoes.md) | corrigida | todas as rotas estão dentro da meta e todos os recursos estão normais |  | certo | 0 |
| [Consulta por inscrito](consultas.md) | corrigida | todas as rotas estão dentro da meta e todos os recursos estão normais |  | certo | 0 |
| [Laço de eventos parado](laco.md) | corrigida | todas as rotas estão dentro da meta e todos os recursos estão normais |  | certo | 1 |
| [Fornecedor sem limite](fornecedor.md) | corrigida | todas as rotas estão dentro da meta e todos os recursos estão normais |  | certo | 1 |

Gerado por `npm run relatorios` a partir da telemetria e das respostas do `qwen3:4b-instruct` gravadas em 22/12/2026. Não edite à mão.
