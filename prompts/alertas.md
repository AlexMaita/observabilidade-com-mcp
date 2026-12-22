# Alertas disparados

Use só as ferramentas de leitura do MCP `grafana`.

1. Liste as regras com `alerting_rules_read`, `operation: "list"` e `datasource_uid: "prometheus"`. Sem o `datasource_uid`, ela só devolve as regras criadas dentro do Grafana, e as deste projeto estão no Prometheus.
2. Veja o que está disparado agora, com os rótulos de cada um, usando `query_prometheus`:

```promql
ALERTS{alertstate="firing"}
```

3. Há quantos segundos a condição de cada alerta é verdadeira:

```promql
time() - ALERTS_FOR_STATE
```

Responda em uma tabela: alerta, severidade, rota (quando houver), há quanto tempo e a frase do `summary`. Comece pelos de severidade `critica`. Se nada disparou, diga isso e pare.
