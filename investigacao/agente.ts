import type { Janela } from '../carga/carga.ts';
import { abrirCaderno, type Evidencia } from './caderno.ts';
import { conferir } from './conferir.ts';
import { criarFerramentas, type Ferramenta, PedidoInvalido } from './ferramentas.ts';
import { CAUSAS, ESQUEMA_DO_LAUDO, type Laudo } from './laudo.ts';
import { chaveDe, type Consultar } from './mcp.ts';
import type { Mensagem, Modelo, Resposta } from './modelo.ts';

export type Gasto = Resposta['gasto'];

export type Passo =
  | { tipo: 'consulta'; ferramenta: string; argumentos: unknown; chamadas: string[]; evidencias: Evidencia[]; falha: string | null; gasto: Gasto }
  | { tipo: 'recusa'; laudo: unknown; problemas: string[]; gasto: Gasto }
  | { tipo: 'laudo'; laudo: Laudo; citadas: Evidencia[]; gasto: Gasto }
  | { tipo: 'desistencia'; motivo: string };

const MAXIMO_DE_IDAS = 12;

const INSTRUCOES = `Você investiga uma API de inscrição em corridas de rua olhando só a telemetria.
Chame uma ferramenta por vez:
1. ver_rotas e depois ver_recursos.
2. Se tudo está dentro da meta e normal, chame concluir com a causa sem_problema. Lentidão dentro da meta não é problema.
3. Senão, chame ler_erros da rota suspeita, listar_rastros e abrir_rastro do mais suspeito.
4. Chame concluir com os números das evidências que provam a causa.
Um recurso fora do normal vem antes dos sintomas: a rota que mais falha pode ser só vítima dele. Procure quem o prendeu, mesmo que não falhe.
Cite só números que apareceram. Não escreva arquivo nem linha: eles vêm do rastro citado.
Causas possíveis:
${Object.entries(CAUSAS).map(([nome, descricao]) => `- ${nome}: ${descricao}`).join('\n')}`;

const CONCLUIR = { nome: 'concluir', descricao: 'Entrega o laudo e encerra a investigação.', esquema: ESQUEMA_DO_LAUDO };

/** O laço inteiro: o modelo escolhe a ferramenta, o código consulta o MCP, e o laudo só sai se a conferência aceitar. */
export async function* investigar({ consultar, modelo, janela }: { consultar: Consultar; modelo: Modelo; janela: Janela }): AsyncGenerator<Passo> {
  const respostas: Record<string, string> = {};
  const caderno = abrirCaderno();
  const ferramentas = criarFerramentas(
    async (ferramenta, argumentos) => (respostas[chaveDe(ferramenta, argumentos)] = await consultar(ferramenta, argumentos)),
    janela,
    caderno,
  );
  const jaFeitas = new Set<string>();
  const mensagens: Mensagem[] = [
    { role: 'system', content: INSTRUCOES },
    { role: 'user', content: 'Clientes reclamam da API. Descubra a causa na telemetria desta janela, ou diga que não há problema.' },
  ];

  for (let ida = 1; ida <= MAXIMO_DE_IDAS; ida++) {
    const { mensagem, gasto } = await modelo(mensagens, [...ferramentas, CONCLUIR]);
    const chamada = mensagem.tool_calls?.[0] ?? acharNoTexto(mensagem.content);
    if (!chamada) {
      mensagens.push({ role: 'assistant', content: mensagem.content }, { role: 'user', content: 'Responda chamando uma ferramenta. Para encerrar, chame concluir.' });
      continue;
    }
    // Uma chamada por ida: as outras seriam escolhidas sem ler a resposta da primeira.
    mensagens.push({ role: 'assistant', content: mensagem.tool_calls ? (mensagem.content ?? '') : '', tool_calls: [chamada] });
    const responder = (texto: string) => mensagens.push({ role: 'tool', tool_call_id: chamada.id, content: texto });
    const { name: nome, arguments: textoDosArgumentos } = chamada.function;

    if (nome === CONCLUIR.nome) {
      const lido = ESQUEMA_DO_LAUDO.safeParse(lerJson(textoDosArgumentos));
      const problemas = lido.success ? conferir(lido.data, caderno, respostas) : lido.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`);
      if (lido.success && !problemas.length) {
        const { causa, metrica, log, rastro } = lido.data;
        const { rota, lugar } = (causa !== 'sem_problema' && caderno.achar(rastro.trim())) || { rota: null, lugar: null };
        const laudo = { ...lido.data, rota: rota ?? '', arquivo: lugar?.arquivo ?? '', linha: lugar?.linha ?? 0 };
        yield { tipo: 'laudo', laudo, citadas: [metrica, log, rastro].flatMap((id) => caderno.achar(id.trim()) ?? []), gasto };
        return;
      }
      yield { tipo: 'recusa', laudo: lido.data ?? lerJson(textoDosArgumentos), problemas, gasto };
      responder(`Laudo recusado. ${problemas.join(' ')} Corrija e chame concluir de novo.`);
      continue;
    }

    const antes = Object.keys(respostas).length;
    const { evidencias, falha } = await usar(ferramentas, nome, lerJson(textoDosArgumentos), jaFeitas);
    yield { tipo: 'consulta', ferramenta: nome, argumentos: lerJson(textoDosArgumentos), chamadas: Object.keys(respostas).slice(antes), evidencias, falha, gasto };
    responder(falha ?? (evidencias.map(({ id, resumo }) => `${id} ${resumo}`).join('\n') || 'Nada encontrado nesta janela.'));
  }
  yield { tipo: 'desistencia', motivo: `Parou no teto de ${MAXIMO_DE_IDAS} idas ao modelo sem um laudo aceito.` };
}

/** Modelo pequeno às vezes escreve concluir({...}) no texto em vez de chamar a ferramenta. O laudo é o mesmo. */
function acharNoTexto(texto: string | null) {
  const escrita = texto?.match(/concluir\((\{[\s\S]*\})\)/);
  return escrita && { id: 'escrita', type: 'function' as const, function: { name: CONCLUIR.nome, arguments: escrita[1]! } };
}

async function usar(ferramentas: Ferramenta[], nome: string, argumentos: unknown, jaFeitas: Set<string>): Promise<{ evidencias: Evidencia[]; falha: string | null }> {
  const falhar = (falha: string) => ({ evidencias: [], falha });
  const ferramenta = ferramentas.find((uma) => uma.nome === nome);
  if (!ferramenta) return falhar(`A ferramenta ${nome} não existe.`);
  const lidos = ferramenta.esquema.safeParse(argumentos);
  if (!lidos.success) return falhar(`Argumento inválido em ${nome}: ${lidos.error.issues.map(({ message }) => message).join('. ')}`);
  const chave = `${nome} ${JSON.stringify(lidos.data)}`;
  if (jaFeitas.has(chave)) return falhar('Você já fez esta consulta, e a resposta está acima. Siga para o próximo passo.');
  try {
    const evidencias = await ferramenta.usar(lidos.data);
    jaFeitas.add(chave);
    return { evidencias, falha: null };
  } catch (erro) {
    // Pedido errado volta para o modelo corrigir. MCP fora do ar interrompe a investigação.
    if (erro instanceof PedidoInvalido) return falhar(erro.message);
    throw erro;
  }
}

function lerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return texto;
  }
}
