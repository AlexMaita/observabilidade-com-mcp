# Erros recentes

Use só as ferramentas de leitura do MCP `grafana`. Janela: últimos 15 minutos.

1. Leia os registros de erro com `query_loki_logs`, fonte `loki`:

```logql
{service_name="passo-largo-api"} | severity_text="error"
```

Cada registro traz `http_route`, `exception_message`, `exception_stacktrace` e `trace_id`.

2. Conte por rota:

```logql
sum by (http_route) (count_over_time({service_name="passo-largo-api"} | severity_text="error" [5m]))
```

3. Para cada mensagem diferente, pegue um `trace_id` e abra com `get_tempo_trace`. Anote as operações de banco: quantas foram e quanto somaram.
4. Procure pedidos lentos que não chegaram a falhar, com `search_tempo_traces`, fonte `tempo`:

```traceql
{ resource.service.name = "passo-largo-api" && kind = server && duration > 250ms }
```

Responda em uma tabela: rota, mensagem, quantas vezes, `trace_id` de exemplo, arquivo e linha da pilha, operações de banco no rastro. Não junte mensagens parecidas de rotas diferentes.
