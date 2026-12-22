import { mkdirSync, writeFileSync } from 'node:fs';
import { DEFEITOS } from '../api/defeitos.ts';
import type { Passo } from './agente.ts';
import { arquivoDoModelo, avaliar, type Resultado } from './avaliar.ts';
import { CASOS } from './casos.ts';
import { type Causa, CAUSAS } from './laudo.ts';
import { lerGravacao } from './modelo.ts';

const RODADA = 'prova';
const FERRAMENTAS: Record<string, string> = {
  ver_rotas: 'olhou as métricas das rotas',
  ver_recursos: 'olhou os recursos do servidor',
  ler_erros: 'leu os registros de erro',
  listar_rastros: 'procurou rastros lentos ou com erro',
  abrir_rastro: 'abriu um rastro',
};

/** Os relatórios saem das gravações, com o acerto e o erro do investigador. Ninguém os escreve à mão. */
export async function escreverRelatorios(): Promise<Record<string, string>> {
  const resultados = await avaliar(RODADA);
  const { modelo, gravadoEm } = lerGravacao(arquivoDoModelo(RODADA));
  const origem = `Gerado por \`npm run relatorios\` a partir da telemetria e das respostas do \`${modelo}\` gravadas em ${dia(gravadoEm)}. Não edite à mão.`;
  const arquivos: Record<string, string> = {};

  for (const defeito of DEFEITOS) {
    const { titulo, sintoma, causa, arquivo, funcao } = CASOS[defeito];
    const [quebrada, corrigida] = resultados.filter((resultado) => resultado.defeito === defeito);
    arquivos[`${defeito}.md`] = [
      `# ${titulo}`,
      `Reclamação: ${minuscula(sintoma)}`,
      `Resposta certa: ${CAUSAS[causa]}. Fica em \`${arquivo}\`, função \`${funcao}\`.`,
      '## Com o defeito ligado',
      ...escreverCaso(quebrada!),
      '## Com a versão corrigida, no mesmo roteiro de pedidos',
      ...escreverCaso(corrigida!),
      origem,
    ].join('\n\n') + '\n';
  }

  const certos = resultados.filter(({ nota }) => nota.acertou).length;
  arquivos['README.md'] = [
    '# Relatórios de diagnóstico',
    `${certos} de ${resultados.length} investigações certas. Uma investigação só conta como certa se a causa e a função do código estiverem certas ou, na versão corrigida, se o laudo disser que não há problema.`,
    tabela(
      ['Caso', 'Versão', 'Causa no laudo', 'Lugar no laudo', 'Resultado', 'Laudos recusados'],
      resultados.map(({ defeito, versao, laudo, nota, passos }) => [
        `[${CASOS[defeito].titulo}](${defeito}.md)`,
        versao === 'corrigida' ? 'corrigida' : 'com defeito',
        laudo ? CAUSAS[laudo.causa] : '',
        laudo?.arquivo ? `\`${laudo.arquivo}:${laudo.linha}\`` : '',
        veredito(laudo, nota),
        String(passos.filter(({ tipo }) => tipo === 'recusa').length),
      ]),
    ),
    origem,
  ].join('\n\n') + '\n';
  return arquivos;
}

function escreverCaso({ laudo, nota, passos }: Resultado): string[] {
  const fim = passos.at(-1)!;
  const blocos = [`**Resultado: ${veredito(laudo, nota)}.**`];
  if (laudo && fim.tipo === 'laudo') {
    blocos.push(
      `Causa no laudo: ${CAUSAS[laudo.causa]}.`,
      `> ${laudo.explicacao.replaceAll('\n', ' ')}`,
      [laudo.rota && `- Rota: \`${laudo.rota}\``, laudo.arquivo && `- Código: \`${laudo.arquivo}:${laudo.linha}\``, laudo.correcao && `- Correção sugerida: ${laudo.correcao}`].filter(Boolean).join('\n'),
      tabela(['Evidência citada', 'O que ela mostra'], fim.citadas.map(({ id, resumo }) => [id, resumo])),
    );
  }
  blocos.push('Caminho do investigador:', passos.map((passo, i) => `${i + 1}. ${descrever(passo)}`).join('\n'), somarGasto(passos));
  return blocos.filter(Boolean);
}

function descrever(passo: Passo): string {
  if (passo.tipo === 'desistencia') return passo.motivo;
  if (passo.tipo === 'laudo') return 'Entregou o laudo, e a conferência aceitou.';
  if (passo.tipo === 'recusa') {
    const { causa } = Object(passo.laudo) as { causa?: Causa };
    return `Entregou um laudo${causa && causa in CAUSAS ? ` com a causa "${CAUSAS[causa]}"` : ''}, e a conferência recusou: ${passo.problemas.join(' ')}`;
  }
  const alvo = Object.values((passo.argumentos ?? {}) as Record<string, string>).join(', ');
  const nome = FERRAMENTAS[passo.ferramenta] ?? `chamou ${passo.ferramenta}`;
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)}${alvo && ` (\`${alvo}\`)`}. ${passo.falha ?? (passo.evidencias.map(({ id }) => id).join(', ') || 'Nada encontrado.')}`;
}

function somarGasto(passos: Passo[]): string {
  const gastos = passos.flatMap((passo) => ('gasto' in passo ? [passo.gasto] : []));
  const somar = (campo: 'ms' | 'entrada' | 'saida') => gastos.reduce((total, gasto) => total + gasto[campo], 0);
  return `Gasto: ${somar('entrada').toLocaleString('pt-BR')} tokens lidos, ${somar('saida').toLocaleString('pt-BR')} escritos e ${Math.round(somar('ms') / 1000)} s de modelo.`;
}

const veredito = (laudo: Resultado['laudo'], { acertou, causaCerta, lugarCerto }: Resultado['nota']) => (acertou ? 'certo' : !laudo ? 'sem laudo' : causaCerta ? 'causa certa, lugar errado' : lugarCerto ? 'lugar certo, causa errada' : 'errado');
const tabela = (colunas: string[], linhas: string[][]) => [colunas, colunas.map(() => '---'), ...linhas].map((celulas) => `| ${celulas.map((celula) => celula.replaceAll('|', '\\|')).join(' | ')} |`).join('\n');
const minuscula = (texto: string) => `${texto.charAt(0).toLowerCase()}${texto.slice(1)}`;
const dia = (data: string) => data.split('-').reverse().join('/');

if (import.meta.main) {
  mkdirSync('relatorios', { recursive: true });
  for (const [nome, texto] of Object.entries(await escreverRelatorios())) writeFileSync(`relatorios/${nome}`, texto);
}
