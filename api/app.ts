import Fastify, { type FastifyError, LogController } from 'fastify';
import type { Knex } from 'knex';
import { LIMITES } from './configuracao.ts';
import { criarDefeitos, DEFEITOS, type Defeito } from './defeitos.ts';
import { inscrever, type NovaInscricao } from './rotas/inscricao.ts';

export interface Partes {
  banco: Knex;
  fornecedor: string;
  /** Voltas da conta do selo, medidas ao ligar. */
  voltasDoSelo: number;
  registrar?: boolean;
}

const COM_ID = { params: { type: 'object', properties: { id: { type: 'integer', minimum: 1 } } } };
const COM_DEFEITO = { params: { type: 'object', properties: { nome: { enum: DEFEITOS } } } };
const INSCRICAO = {
  body: {
    type: 'object',
    required: ['corrida_id', 'equipe_id', 'apelido', 'segundos_por_km'],
    additionalProperties: false,
    properties: {
      corrida_id: { type: 'integer', minimum: 1, maximum: 3 },
      equipe_id: { type: 'integer', minimum: 1, maximum: 8 },
      apelido: { type: 'string', minLength: 1, maxLength: 60 },
      segundos_por_km: { type: 'integer', minimum: 150, maximum: 900 },
    },
  },
};
type ComId = { Params: { id: number } };
type ComDefeito = { Params: { nome: Defeito } };

export function criarApi({ banco, fornecedor, voltasDoSelo, registrar = true }: Partes) {
  const api = Fastify({
    logger: registrar,
    logController: new LogController({ disableRequestLogging: true }),
    handlerTimeout: LIMITES.prazoDoPedidoMs,
  });
  const defeitos = criarDefeitos(banco);

  // Quem chama recebe sempre a mesma frase. A causa fica no registro, junto do rastro.
  api.setErrorHandler<FastifyError>((erro, pedido, resposta) => {
    const status = erro.statusCode ?? 500;
    if (status < 500) return resposta.code(status).send({ erro: erro.message });
    pedido.log.error({ err: erro, 'http.route': pedido.routeOptions.url }, 'pedido falhou');
    return resposta.code(status).send({ erro: 'Não foi possível concluir o pedido. Tente de novo em instantes.' });
  });

  api.addHook('onResponse', async (pedido, resposta) => {
    if (resposta.statusCode < 500) pedido.log.info({ 'http.route': pedido.routeOptions.url, 'http.response.status_code': resposta.statusCode }, 'pedido atendido');
  });

  api.get('/corridas', () => banco('corridas').orderBy('id'));

  api.get<ComId>('/corridas/:id/inscritos', { schema: COM_ID }, ({ params }) => defeitos.listarInscritos()(banco, params.id));

  api.get<ComId>('/corridas/:id/largada', { schema: COM_ID }, ({ params }) => defeitos.montarLargada()(banco, params.id));

  api.get<ComId>('/inscricoes/:id/comprovante', { schema: COM_ID, handlerTimeout: LIMITES.prazoDoComprovanteMs }, async ({ params }, resposta) => {
    const inscricao = await banco('inscricoes').where({ id: params.id }).first();
    if (!inscricao) return resposta.code(404).send({ erro: 'Inscrição não encontrada.' });
    const selo = await defeitos.gerarSelo()(`${inscricao.id} ${inscricao.apelido}`, voltasDoSelo);
    return { inscricao: inscricao.id, apelido: inscricao.apelido, selo };
  });

  api.post<{ Body: NovaInscricao }>('/inscricoes', { schema: INSCRICAO }, async ({ body }, resposta) => {
    const chip = await defeitos.reservarChip()(fornecedor, body.apelido);
    return resposta.code(201).send(await inscrever(banco, body, chip));
  });

  // A API só começa a escutar com o banco pronto, então responder já é estar de pé.
  api.get('/saude', async () => ({ situacao: 'de pé' }));

  api.get('/defeitos', () => defeitos.situacao());
  api.post<ComDefeito>('/defeitos/:nome/ligar', { schema: COM_DEFEITO }, async ({ params }) => {
    defeitos.ligar(params.nome);
    return defeitos.situacao();
  });
  api.post<ComDefeito>('/defeitos/:nome/recomecar', { schema: COM_DEFEITO }, async ({ params }) => {
    await defeitos.recomecar(params.nome);
    return defeitos.situacao();
  });

  return api;
}
