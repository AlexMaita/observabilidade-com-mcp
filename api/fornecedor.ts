import { createServer } from 'node:http';
import { setTimeout as dormir } from 'node:timers/promises';

/**
 * Fornecedor de chips de cronometragem de mentira. Fica em outro processo e não manda telemetria,
 * como um serviço de terceiros: a API só enxerga o lado de cá da chamada.
 * `PUT /atraso/5000` faz cada reserva levar 5 segundos.
 */
export function criarFornecedor() {
  let atrasoMs = 20;
  let reservados = 0;
  return createServer(async (pedido, resposta) => {
    pedido.resume();
    const novoAtraso = pedido.method === 'PUT' && pedido.url?.match(/^\/atraso\/(\d{1,5})$/)?.[1];
    if (novoAtraso) {
      atrasoMs = Number(novoAtraso);
      return resposta.writeHead(204).end();
    }
    if (pedido.method !== 'POST' || pedido.url !== '/chips') return resposta.writeHead(404).end();
    await dormir(atrasoMs);
    resposta.writeHead(201, { 'content-type': 'application/json' });
    resposta.end(JSON.stringify({ chip: `F${String(++reservados).padStart(5, '0')}` }));
  });
}

if (import.meta.main) {
  const porta = Number(process.env.PORTA_DO_FORNECEDOR ?? 4279);
  criarFornecedor().listen(porta, process.env.ENDERECO_DO_FORNECEDOR ?? '127.0.0.1', () => console.log(`Fornecedor de chips na porta ${porta}`));
}
