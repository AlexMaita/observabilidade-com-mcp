import { arquivoDoModelo } from '../investigacao/avaliar.ts';
import { lerMcp, lerPorta, lerServico } from '../investigacao/configuracao.ts';
import { aoVivo, lerGravacao, repetirModelo } from '../investigacao/modelo.ts';
import { criarBancada, RODADA } from './bancada.ts';
import { criarServidor } from './servidor.ts';

// Na demonstração, cada resposta demora o que demorou de verdade, até este teto.
const ESPERA_MAXIMA_MS = 1200;

const porta = lerPorta(process.env);
const servico = lerServico(process.env);
const mcp = lerMcp(process.env);
if (mcp && !servico) throw new Error('Com a pilha ligada a telemetria é nova, e o modelo gravado não a conhece. Preencha LLM_BASE_URL e LLM_MODEL no .env.');

const gravacao = lerGravacao(arquivoDoModelo(RODADA));
const bancada = await criarBancada({
  modelo: servico?.modelo ?? gravacao.modelo,
  canal: servico ? aoVivo(servico) : repetirModelo(gravacao, ESPERA_MAXIMA_MS),
  gravadoEm: gravacao.gravadoEm,
  modeloAoVivo: servico !== null,
  mcp,
});

const servidor = criarServidor(bancada);
servidor.on('error', (erro: NodeJS.ErrnoException) => {
  console.error(erro.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso. Troque PORTA_DA_TELA no .env.` : erro);
  process.exit(1);
});
servidor.listen(porta, '127.0.0.1', () => {
  console.log(`Tela em http://127.0.0.1:${porta}`);
  console.log(servico ? `Modelo ao vivo: ${servico.modelo}` : 'Demonstração com telemetria e respostas gravadas. Nada sai deste computador.');
});
