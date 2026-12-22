# Mapa de dependências a partir de um rastro

Use só as ferramentas de leitura do MCP `grafana`. Fonte de rastros: `tempo`. Janela: últimos 15 minutos.

1. Ache um pedido completo com `search_tempo_traces`. Uma inscrição passa pelo banco e pelo fornecedor de chips:

```traceql
{ resource.service.name = "passo-largo-api" && span.http.route = "/inscricoes" }
```

2. Abra o rastro com `get_tempo_trace`.
3. Desenhe um diagrama Mermaid `flowchart LR` com a API, o banco e cada serviço de fora. Em cada seta escreva a operação, quantas vezes ela aconteceu e o tempo somado.

Use só o que está nos trechos do rastro: `db.system.name`, `db.query.text`, `url.full` e `code.file.path`. O fornecedor de chips não manda telemetria, então ele aparece só como destino da chamada. Diga qual dependência gastou mais tempo.
