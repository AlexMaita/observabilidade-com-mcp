# Taxa de pedidos e demora por rota

Use só as ferramentas de leitura do MCP `grafana`. Fonte de métricas: `prometheus`. Janela: últimos 15 minutos.

Rode estas consultas com `query_prometheus` e monte uma tabela com uma linha por rota.

Pedidos por segundo:

```promql
sum by (http_route) (rate(http_server_request_duration_seconds_count[1m]))
```

Fração de respostas 5xx:

```promql
sum by (http_route) (rate(http_server_request_duration_seconds_count{http_response_status_code=~"5.."}[1m])) / sum by (http_route) (rate(http_server_request_duration_seconds_count[1m]))
```

Duração em que 95% dos pedidos terminam:

```promql
histogram_quantile(0.95, sum by (http_route, le) (rate(http_server_request_duration_seconds_bucket[1m])))
```

Colunas: rota, pedidos por segundo, fração de erro, duração (95%). Ordene pela fração de erro. Uma rota sem linha na segunda consulta não teve erro. No fim, diga qual rota olhar primeiro e por quê.
