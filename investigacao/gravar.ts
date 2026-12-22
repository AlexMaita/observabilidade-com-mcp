import { spawnSync } from 'node:child_process';
import { avaliar, arquivoDoModelo, emTexto } from './avaliar.ts';
import { lerServico } from './configuracao.ts';
import { aoVivo, gravar } from './modelo.ts';

// npm run gravar -- <rodada>
// Pergunta ao modelo de verdade, sobre a telemetria já coletada, o que ainda não foi gravado.

const CHAMADAS_POR_LOTE = 15;

const servico = lerServico(process.env);
if (!servico) throw new Error('Preencha LLM_BASE_URL e LLM_MODEL no .env para gravar.');
const rodada = process.argv[2] ?? 'prova';

let feitas = 0;
const canal = gravar(arquivoDoModelo(rodada), servico.modelo, aoVivo(servico), async () => {
  // O servidor do Ollama acumula memória com as conversas. Descarregar a cada lote devolve.
  if (feitas > 0 && feitas % CHAMADAS_POR_LOTE === 0) descarregar();
  feitas++;
});
for (const resultado of await avaliar(rodada, canal, servico.modelo)) console.log(emTexto(resultado));
console.log(`${feitas} chamadas novas ao modelo`);
descarregar();

function descarregar() {
  if (process.env.OLLAMA) spawnSync(process.env.OLLAMA, ['stop', servico!.modelo]);
}
