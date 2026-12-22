// Carregado com `node --import` antes da API, para as instrumentações entrarem antes dos módulos que elas observam.
// Endereço, protocolo e intervalo de envio vêm das variáveis OTEL_* do docker-compose.yml.
import { register } from 'node:module';
import { FastifyOtelInstrumentation } from '@fastify/otel';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { PinoInstrumentation } from '@opentelemetry/instrumentation-pino';
import { RuntimeNodeInstrumentation } from '@opentelemetry/instrumentation-runtime-node';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { AggregationType } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';

register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);

// Faixas mais finas perto dos prazos da API (0,4 s e 0,6 s), para o percentil não errar por muito.
const FAIXAS_EM_SEGUNDOS = [0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1, 1.25, 1.5, 2, 3, 4, 6, 10];

const sdk = new NodeSDK({
  instrumentations: [
    new HttpInstrumentation({ ignoreIncomingRequestHook: foraDaTelemetria }),
    new FastifyOtelInstrumentation({ registerOnInitialization: true, instrumentHooks: false, instrumentHandler: false }),
    new PgInstrumentation(),
    new UndiciInstrumentation(),
    new PinoInstrumentation(),
    new RuntimeNodeInstrumentation(),
  ],
  views: [
    {
      instrumentName: 'http.server.request.duration',
      aggregation: { type: AggregationType.EXPLICIT_BUCKET_HISTOGRAM, options: { boundaries: FAIXAS_EM_SEGUNDOS } },
    },
  ],
});

sdk.start();
process.once('SIGTERM', () => sdk.shutdown().finally(() => process.exit(0)));

// Ligar um defeito não pode deixar rastro: a investigação teria a resposta antes de começar.
function foraDaTelemetria({ url = '' }: { url?: string }): boolean {
  return url === '/saude' || url.startsWith('/defeitos');
}
