# Observabilidade com MCP

Uma API com quatro defeitos que se ligam e desligam, a telemetria completa dela e um agente que procura a causa usando só as ferramentas do MCP do Grafana.

O caso é fictício: a API de inscrições em corridas de rua do Clube Passo Largo. A telemetria e as respostas do modelo são reais, gravadas em um computador comum.

![Mural com métrica, registros e rastros no mesmo relógio e as evidências citadas no laudo acesas](docs/tela.png)

## O que tem dentro

| Parte | O que faz |
|---|---|
| API | Fastify, Knex e PostgreSQL, com quatro defeitos, a versão corrigida ao lado e uma rota para recomeçar. Quem chama só vê um erro genérico |
| Telemetria | OpenTelemetry com métricas, registros e rastros por OTLP, passando por um coletor |
| Pilha | Prometheus, Loki, Tempo e Grafana em containers, com fontes, painel, quatro alertas e os elos entre os sinais como código |
| MCP | o `mcp-grafana` oficial em modo somente leitura, só em `127.0.0.1`, pronto para o Claude Code pelo `.mcp.json` |
| Investigador | agente pequeno com um modelo local. Todo laudo passa por uma conferência em código, que recusa evidência inventada |
| Mural | três faixas no mesmo relógio, e cada passo do agente acende o pedaço que ele leu |

| Pasta | Conteúdo |
|---|---|
| `api/` | a API, os defeitos em `api/rotas/` e a instrumentação |
| `carga/` | o gerador de carga, com semente |
| `pilha/` | configuração do coletor, dos três bancos, dos alertas e do Grafana |
| `investigacao/` | consultas ao MCP, ferramentas do agente, conferência e avaliação |
| `prompts/` | prompts de investigação para o cliente MCP que você usa |
| `relatorios/` | diagnóstico dos quatro casos, com o acerto e o erro do agente |
| `dados/` | a telemetria e as respostas do modelo, gravadas em 22/12/2026 |
| `tela/` | o mural, em HTML, CSS e JavaScript puros |

## Os quatro defeitos

| Defeito | O que a pessoa percebe | O que acontece por dentro |
|---|---|---|
| Conexões presas | todas as rotas passam a dar erro | uma rota pega conexões do pool e não devolve. Quatro chamadas bastam |
| Consulta por inscrito | a largada da corrida grande não abre | uma consulta para cada um dos 1.200 inscritos |
| Laço de eventos parado | rotas simples falham sem padrão | uma conta pesada roda no laço de eventos, e as outras rotas esperam |
| Fornecedor sem limite | a inscrição leva vários segundos | a API espera um serviço de fora pelo tempo que ele quiser levar |

## Como rodar

Precisa do Node.js 24 ou mais novo. Sem chave, sem conta, sem Docker e sem modelo:

```
npm install
npm run tela
```

Abra http://127.0.0.1:4271, escolha uma reclamação e clique em Investigar.

Neste modo a telemetria e as respostas do modelo vêm das gravações. O agente, as consultas e a conferência rodam de verdade sobre elas.

### Com a pilha ligada

Precisa do Docker, com perto de 900 MB de memória livre. A primeira vez baixa as imagens, perto de 4 GB no disco.

```
npm run pilha
npm run carga -- conexoes
```

O Grafana abre em http://127.0.0.1:4272, sem senha e só para leitura. Os outros defeitos são `consultas`, `laco` e `fornecedor`, e `npm run carga -- conexoes corrigida` passa o mesmo roteiro de pedidos pela versão corrigida. `npm run pilha:parar` desliga tudo.

Para investigar com o Claude Code, abra esta pasta nele com a pilha ligada, aceite o servidor `grafana` e cole um dos [prompts](prompts/README.md).

### Com o modelo ligado

Instale o [Ollama](https://ollama.com), baixe o modelo e crie o `.env`:

```
ollama pull qwen3:4b-instruct
cp .env.example .env        # no PowerShell: Copy-Item .env.example .env
```

Preencha `LLM_BASE_URL=http://127.0.0.1:11434/v1` e `LLM_MODEL=qwen3:4b-instruct` e ligue a tela de novo. Com `MCP_URL=http://127.0.0.1:4273/mcp` também preenchido, Investigar provoca o defeito na API ligada, espera 85 segundos e lê a telemetria nova.

Outro serviço no formato da OpenAI entra pelas mesmas variáveis, com `LLM_API_KEY`. O material de estudo usa Gemma: basta trocar `LLM_MODEL`, mas não testei com ele.

## Como funciona

```mermaid
flowchart LR
  C[Carga] --> A[API com defeito]
  A -- OTLP --> O[Coletor]
  O --> P[(Prometheus)] & L[(Loki)] & T[(Tempo)]
  P & L & T --> G[Grafana]
  G --> M[MCP do Grafana<br>só leitura]
  M --> F[Ferramentas estreitas]
  F --> I[Investigador]
  I -- laudo --> V{Conferência}
  V -- recusa e diz por quê --> I
  V -- aceita --> D[Laudo com evidência]
```

1. A carga manda uma rajada por segundo durante 75 segundos. Aos 20, o defeito é ligado.
2. O agente recebe a janela e mais nada. Ele não sabe qual defeito está ligado, nem se há um. As rotas que ligam defeitos ficam fora da telemetria.
3. Cada ferramenta consulta o MCP, faz a conta e devolve linhas numeradas: `M6` é uma métrica, `L1` um registro, `R3` um rastro.
4. O laudo só cita esses números, e o código tira do rastro citado a rota, o arquivo e a linha. A conferência procura cada evidência na resposta crua do MCP, letra por letra. Ela também recusa laudo que contradiz as medidas ou deixa sem explicação um recurso fora do normal.
5. O laudo recusado volta para o modelo com o motivo. São até 12 idas ao modelo. Depois disso, a investigação termina sem laudo.

No Grafana, os três sinais se ligam nos dois sentidos: o ponto do gráfico abre o rastro, o rastro abre os registros e as métricas da rota, e o registro abre o rastro e a métrica. No rastro, use o botão de métricas do trecho do pedido: os trechos internos não levam a rota, e o botão deles soma todas.

![Painel do Grafana durante o esgotamento de conexões, com pedidos, erros, duração, conexões por rota, fila, atraso do laço, registros e rastros](docs/grafana.png)

## O que a medição mostrou

Oito investigações com o `qwen3:4b-instruct`, gravadas em 22/12/2026: cada defeito ligado e, no mesmo roteiro de pedidos, a versão corrigida. O laudo só conta como certo com a causa e a função do código certas ou, na corrigida, dizendo que não há problema. **6 de 8 certas.**

| Caso | Com o defeito | Versão corrigida |
|---|---|---|
| Conexões presas | certo | certo |
| Consulta por inscrito | lugar certo, causa errada | certo |
| Laço de eventos parado | sem laudo | certo, depois de uma recusa |
| Fornecedor sem limite | certo | certo, depois de uma recusa |

- **Consulta por inscrito:** o modelo contou as 1.200 repetições da mesma consulta e, mesmo assim, culpou a falta de um índice.
- **Laço parado:** o primeiro laudo tinha a causa certa, mas citava o rastro de uma rota vítima. A conferência recusou, e ele gastou as 12 idas abrindo rastros.
- **Recusas nas corrigidas:** nas duas, o primeiro laudo acusava uma rota que estava dentro da meta.

Cada investigação levou de 13 a 31 segundos de modelo, em um computador com uma RTX 4060 Ti. A maior conversa teve 3.822 tokens, perto do limite de 4.096 do Ollama. O passo a passo está em [relatorios/](relatorios/README.md).

As gravações foram feitas em duas etapas, porque a pilha e o modelo não cabem juntos na memória deste computador. Com a pilha ligada, a coleta guardou a resposta do MCP para tudo o que o agente pode perguntar. Com a pilha desligada, o modelo investigou sobre essas respostas.

## Decisões técnicas

- **Ferramentas estreitas por cima do MCP.** O caminho óbvio é entregar ao modelo as ferramentas originais do MCP do Grafana. Medi com doze perguntas de leitura: só uma das consultas que o modelo escreveu serviu (`experimentos/cruas.json`). As outras tinham sintaxe inventada, data quebrada ou filtro por um valor que não existe. Aqui o modelo escolhe o que olhar, e o código escreve a consulta, faz a conta e devolve poucas linhas.
- **Conferência na resposta crua, em código.** Um segundo modelo como revisor aceitaria um número plausível. Procurar o trecho literal na resposta do MCP não depende de opinião e cabe em um arquivo. Arquivo e linha nem passam pelo modelo: na primeira versão ele trocava `inscricao.ts` por `inscricoes.ts` e repetia o erro até o teto de idas.
- **Gravar tudo o que o agente pode perguntar, e não só o que ele perguntou.** As ferramentas têm argumentos de um conjunto fechado, então a coleta faz todas as consultas possíveis da janela. Assim o modelo foi gravado depois, com a pilha desligada, e podia escolher qualquer caminho. Gravar só o caminho percorrido exigiria a pilha e o modelo na memória ao mesmo tempo.
- **Conexões em uso por rota.** O pool do Knex só conhece o total, e a instrumentação pronta publica isso. Com o total, o agente veria o pool cheio e não quem o encheu. Uma métrica própria guarda a rota que pediu cada conexão.
- **Acesso anônimo de leitura no Grafana.** Uma conta de serviço pediria criar e guardar um token. Como tudo escuta só em `127.0.0.1`, o papel de leitor sem senha deixa o repositório sem segredo, e o MCP também não consegue escrever.
- **Causas falsas na lista do laudo.** O modelo escolhe entre nove causas, e cinco delas não são nenhum dos quatro defeitos. Oferecer só as quatro certas transformaria a investigação em múltipla escolha fácil.

## Testes

```
npm test                    # 38 testes, sem rede externa, sem Docker e sem modelo
npm run tipos
npm run test:integracao     # 8 testes, com a pilha ligada, perto de três minutos
```

Os 38 testes e a conferência de tipos passam no Windows e no Linux (container `node:24-alpine`). Os 8 de integração passam no Windows, com o Docker Desktop, e no Ubuntu do GitHub Actions.

- **Defeitos:** cada um se reproduz com um PostgreSQL embutido (PGlite), some na versão corrigida e volta ao normal depois de recomeçar. Quem chama só recebe o erro genérico.
- **Investigador:** roda contra um servidor MCP falso e um modelo com roteiro. Evidência inventada, arquivo inventado e laudo que contradiz as medidas são recusados, e o investigador para no teto de idas.
- **Gravações:** as oito investigações se repetem, toda evidência lida é achada letra por letra na resposta do MCP e os relatórios publicados são os que as gravações produzem.
- **Tela:** origem, domínio, tamanho do corpo e lista de arquivos.
- **Integração:** métrica, registro e rastro do mesmo erro chegam aos três bancos, os alertas disparam, o MCP não oferece escrita e toda consulta dos prompts roda. Os elos entre os sinais eu conferi no navegador: o teste só vê que estão configurados.

## Limitações

- **Uma gravação por caso, em um computador.** Temperatura zero e semente fixa, mas outra máquina ou outra versão do Ollama pode responder diferente.
- **O agente foi ajustado para estes defeitos.** Instruções, texto das evidências e regras da conferência mudaram em seis rodadas, sobre outra coleta da mesma API, que não está no repositório. A prova usa uma coleta que o modelo não tinha visto, com outra semente, mas os defeitos são os mesmos. Ela não diz como ele iria com um defeito novo.
- **As metas são minhas.** `investigacao/metas.ts` define o que é lento e o que é fora do normal, e isso mostra ao modelo onde olhar. Em um sistema sem metas combinadas, esse trabalho vem antes.
- **A conferência prova que a evidência existe, e não que a conclusão está certa.** Um laudo pode citar evidência verdadeira e errar a causa. A correção sugerida pelo modelo não é avaliada.
- **O PostgreSQL da pilha não espera o disco** (`synchronous_commit=off`). Com um disco ocupado, a gravação da inscrição levava mais de 2 segundos e parecia um quinto defeito. Por isso a coleta da prova foi refeita uma vez, antes de o modelo ler qualquer uma das duas.
- **O rastro cru das gravações traz o nome da função**, como `gerarSeloCorrigida`, e isso entregaria a resposta. O agente nunca recebeu esse campo, e a API deixou de publicá-lo depois da gravação.
- **O relógio do container não é o do computador.** A diferença chegou a 1 segundo, para os dois lados. Na tabela do mural, o que ficou antes do início da janela aparece como 0 s.
- **A pilha é para o seu computador.** Sem senha, sem TLS e com retenção de 24 horas.
- **Não testado:** pilha e modelo ligados ao mesmo tempo, por falta de memória; macOS; outros modelos.

## Origem

Projeto de estudo inspirado no material público da UniPDS (Engenharia de Software com IA Aplicada), com tema e código próprios. Feito com ajuda de IA (Claude).

## English summary

A road-race registration API with four switchable defects (leaked connections, N+1 queries, blocked event loop, external call with no timeout), each with its fix alongside. Metrics, logs and traces go through OpenTelemetry to Prometheus, Loki, Tempo and Grafana, all provisioned as code. A small agent running a local model investigates each incident using only the read-only Grafana MCP server, and plain code rejects any finding whose evidence is not in the raw MCP response. The demo replays real recorded telemetry and model answers: run `npm install` and `npm run tela`, no keys, Docker or model needed. The full stack runs with `npm run pilha`.

## Licença

[MIT](LICENSE)
