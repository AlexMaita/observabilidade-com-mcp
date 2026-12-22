import { context, metrics } from '@opentelemetry/api';
import { getRPCMetadata } from '@opentelemetry/core';
import knex, { type Knex } from 'knex';
import { LIMITES } from './configuracao.ts';

export const INSCRITOS_NA_MEIA = 1200;
const EQUIPES = ['Asfalto Quente', 'Pulmão de Aço', 'Trote Leve', 'Subida Longa', 'Última Volta', 'Tênis Velho', 'Ladeira Acima', 'Passo Curto'];
const CORRIDAS = [
  { id: 1, nome: 'Meia Maratona do Farol', distancia_km: 21.1, dia: '2027-03-14' },
  { id: 2, nome: 'Dez da Lagoa', distancia_km: 10, dia: '2027-04-11' },
  { id: 3, nome: 'Cinco da Praça', distancia_km: 5, dia: '2027-05-02' },
];
const INSCRITOS_NAS_OUTRAS = 12;

export const abrirBanco = (url: string): Knex => knex({ client: 'pg', connection: url, ...opcoesDoPool });

export const opcoesDoPool = {
  pool: { min: 0, max: LIMITES.conexoes },
  acquireConnectionTimeout: LIMITES.esperaPorConexaoMs,
};

/** Cria as tabelas e a semente, só na primeira vez. */
export async function prepararBanco(banco: Knex): Promise<void> {
  if (await banco.schema.hasTable('inscricoes')) return;
  await banco.schema.createTable('corridas', (t) => {
    t.integer('id').primary();
    t.text('nome').notNullable();
    t.decimal('distancia_km', 4, 1).notNullable();
    t.text('dia').notNullable();
  });
  await banco.schema.createTable('equipes', (t) => {
    t.integer('id').primary();
    t.text('nome').notNullable();
  });
  await banco.schema.createTable('inscricoes', (t) => {
    t.increments('id');
    t.integer('corrida_id').notNullable().references('corridas.id').index();
    t.integer('equipe_id').notNullable().references('equipes.id');
    t.text('apelido').notNullable();
    t.integer('segundos_por_km').notNullable();
    t.text('chip');
  });
  await banco('corridas').insert(CORRIDAS);
  await banco('equipes').insert(EQUIPES.map((nome, i) => ({ id: i + 1, nome })));
  await banco('inscricoes').insert(CORRIDAS.flatMap(({ id }) => inscritosDe(id)));
}

function inscritosDe(corrida: number) {
  const quantos = corrida === 1 ? INSCRITOS_NA_MEIA : INSCRITOS_NAS_OUTRAS;
  return Array.from({ length: quantos }, (_, i) => ({
    corrida_id: corrida,
    equipe_id: (i % EQUIPES.length) + 1,
    apelido: `Atleta ${corrida}-${String(i + 1).padStart(3, '0')}`,
    segundos_por_km: 240 + ((i * 37) % 180),
    chip: `C${corrida}${String(i + 1).padStart(4, '0')}`,
  }));
}

/**
 * Publica quantas conexões cada rota está segurando. O pool do Knex só sabe o total, e o total
 * não diz quem pegou e não devolveu.
 */
export function observarConexoes(banco: Knex): void {
  const { pool } = banco.client;
  const pedidas = new Map<number, string>();
  const donas = new Map<unknown, string>();
  const emUso = new Map<string, number>();
  const somar = (rota: string, quanto: number) => emUso.set(rota, (emUso.get(rota) ?? 0) + quanto);

  // O pedido de conexão sai no contexto da rota. A entrega pode acontecer no contexto de quem devolveu.
  pool.on('acquireRequest', (pedido: number) => pedidas.set(pedido, rotaAtual()));
  pool.on('acquireFail', (pedido: number) => pedidas.delete(pedido));
  pool.on('acquireSuccess', (pedido: number, conexao: unknown) => {
    const rota = pedidas.get(pedido) ?? 'sem rota';
    pedidas.delete(pedido);
    donas.set(conexao, rota);
    somar(rota, 1);
  });
  pool.on('release', (conexao: unknown) => {
    somar(donas.get(conexao) ?? 'sem rota', -1);
    donas.delete(conexao);
  });

  const medidor = metrics.getMeter('passo-largo');
  medidor.createObservableGauge('db.client.connection.count', { unit: '{connection}', description: 'Conexões em uso, por rota' }).addCallback((leitura) => {
    for (const [rota, quantas] of emUso) leitura.observe(quantas, { 'http.route': rota, 'db.client.connection.state': 'used' });
  });
  medidor.createObservableGauge('db.client.connection.max', { unit: '{connection}', description: 'Tamanho do pool' }).addCallback((leitura) => leitura.observe(pool.max));
  medidor.createObservableGauge('db.client.connection.pending_requests', { unit: '{request}', description: 'Pedidos na fila do pool' }).addCallback((leitura) => leitura.observe(pool.numPendingAcquires()));
}

const rotaAtual = (): string => getRPCMetadata(context.active())?.route ?? 'sem rota';
