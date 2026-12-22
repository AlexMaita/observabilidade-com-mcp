# Investigação completa

Use só as ferramentas de leitura do MCP `grafana` e os arquivos deste repositório. Fontes: `prometheus`, `loki` e `tempo`. Serviço: `passo-largo-api`. Janela: últimos 15 minutos. Não leia `api/defeitos.ts` nem `investigacao/casos.ts`, que dizem a resposta.

Faça uma etapa por vez e escreva o que achou antes de passar para a seguinte.

**1. Sintoma.** Quais alertas dispararam e desde quando? Quais rotas falham?

```promql
sum by (http_route, http_response_status_code) (increase(http_server_request_duration_seconds_count{http_response_status_code=~"5.."}[15m])) > 0
```

**2. Recursos.** O que saiu do normal? Quem está segurando conexões com o banco?

```promql
sum by (http_route) (db_client_connection_count)
```

```promql
max(db_client_connection_pending_requests)
```

```promql
max(nodejs_eventloop_delay_max_seconds)
```

**3. Registros.** Leia os erros da rota suspeita, e não só os da que mais falha.

```logql
{service_name="passo-largo-api"} | severity_text="error" | line_format "{{.http_route}} {{.exception_message}}"
```

**4. Rastros.** Abra um pedido com erro e um lento. Conte as consultas ao banco e veja qual trecho gastou o tempo.

```traceql
{ resource.service.name = "passo-largo-api" && (status = error || duration > 250ms) } | select(span.code.file.path, span.code.line.number)
```

**5. Código.** Abra o arquivo na linha que o rastro ou a pilha apontou e confirme que ela explica o que você mediu.

**6. Laudo.** Escreva, nesta ordem: causa em uma frase, métrica, registro, rastro, arquivo e linha, correção. Cada afirmação leva o número, o `trace_id` ou o horário de onde saiu. Se a telemetria não basta para uma causa, diga o que falta medir em vez de escolher a mais provável.
