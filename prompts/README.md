# Prompts de investigação

Para usar com o Claude Code ou outro cliente MCP. O arquivo `.mcp.json` da raiz já aponta para o MCP do Grafana em `http://127.0.0.1:4273/mcp`.

1. Ligue a pilha com `npm run pilha`.
2. Provoque um defeito com `npm run carga -- conexoes` (ou `consultas`, `laco`, `fornecedor`).
3. Abra o cliente nesta pasta e cole um dos prompts.

| Prompt | Pergunta que responde |
|---|---|
| [rotas.md](rotas.md) | Quantos pedidos cada rota recebe, quantos falham e quanto demoram |
| [alertas.md](alertas.md) | O que disparou, com que severidade e há quanto tempo |
| [dependencias.md](dependencias.md) | Por onde um pedido passa, a partir de um rastro |
| [erros.md](erros.md) | Quais são os erros recentes e o que aconteceu dentro de cada pedido |
| [investigacao.md](investigacao.md) | Qual é a causa, em etapas, com evidência e linha do código |

## O que costuma ajudar

- **Dê a janela.** "Desde as 14h05" vale mais que "agora". Sem janela, o cliente mistura casos.
- **Filtre pelo serviço.** `service_name="passo-largo-api"` nos registros e `resource.service.name="passo-largo-api"` nos rastros.
- **Use o `trace_id` como elo.** Cada registro de erro traz o do seu pedido, e o rastro mostra o que ele fez por dentro.
- **Comece pelo alerta.** O rótulo `http_route` já corta a busca para uma rota.
- **Peça a evidência junto.** Uma causa sem número, registro ou rastro é palpite.
- **Desconfie da rota que mais falha.** Ela pode ser só a vítima de outra que prendeu um recurso.

Cada consulta destes arquivos roda no teste de integração. O texto em volta é um ponto de partida: a resposta depende do modelo do seu cliente.
