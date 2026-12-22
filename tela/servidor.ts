import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { DEFEITOS } from '../api/defeitos.ts';
import type { Bancada } from './bancada.ts';

const PASTA = new URL('./publico/', import.meta.url);
const ARQUIVOS: Record<string, [nome: string, tipo: string]> = {
  '/': ['index.html', 'text/html'],
  '/estilo.css': ['estilo.css', 'text/css'],
  '/icone.svg': ['icone.svg', 'image/svg+xml'],
  ...Object.fromEntries(['app.js', 'mural.js', 'investigacao.js', 'tabelas.js', 'dom.js'].map((nome) => [`/${nome}`, [nome, 'text/javascript']])),
};
const SEGURANCA = {
  'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};
const LIMITE_DO_CORPO = 1024;

const Pedido = z.object({ defeito: z.enum(DEFEITOS), versao: z.enum(['com-defeito', 'corrigida']) });

export function criarServidor(bancada: Bancada) {
  let ocupado = false;

  async function atender(pedido: IncomingMessage, resposta: ServerResponse) {
    // Só aceita quem chamou pelo endereço local: barra página de fora que aponte um domínio para cá.
    const host = pedido.headers.host ?? '';
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return responder(resposta, 403, { erro: 'Abra a tela por 127.0.0.1.' });
    const { pathname, searchParams } = new URL(pedido.url ?? '/', `http://${host}`);

    if (pedido.method === 'GET') {
      const arquivo = ARQUIVOS[pathname];
      if (arquivo) return resposta.writeHead(200, { ...SEGURANCA, 'content-type': `${arquivo[1]}; charset=utf-8` }).end(readFileSync(new URL(arquivo[0], PASTA)));
      if (pathname === '/api/inicio') return responder(resposta, 200, bancada.inicio);
      if (pathname === '/api/faixa') {
        const lido = Pedido.safeParse(Object.fromEntries(searchParams));
        return lido.success ? responder(resposta, 200, await bancada.faixa(lido.data)) : responder(resposta, 400, { erro: 'Este caso não existe.' });
      }
    }

    if (pedido.method === 'POST' && pathname === '/api/investigar') {
      if (pedido.headers.origin !== `http://${host}`) return responder(resposta, 403, { erro: 'Pedido de outra origem.' });
      const lido = Pedido.safeParse(await lerCorpo(pedido));
      if (!lido.success) return responder(resposta, 400, { erro: 'Este caso não existe.' });
      if (ocupado) return responder(resposta, 409, { erro: 'Já há uma investigação andando. Espere ela terminar.' });
      ocupado = true;
      try {
        await transmitir(resposta, bancada.investigar(lido.data));
      } finally {
        ocupado = false;
      }
      return;
    }
    return responder(resposta, 404, { erro: 'Não encontrado.' });
  }

  return createServer((pedido, resposta) => {
    atender(pedido, resposta).catch((erro: Error) => {
      if (resposta.headersSent) return resposta.end();
      responder(resposta, erro instanceof CorpoInvalido ? 400 : 500, { erro: erro.message });
    });
  });
}

/** Um evento por linha, na hora em que acontece. Erro no meio do caminho vira o último evento. */
async function transmitir(resposta: ServerResponse, eventos: AsyncIterable<object>) {
  resposta.writeHead(200, { ...SEGURANCA, 'content-type': 'application/x-ndjson; charset=utf-8' });
  try {
    for await (const evento of eventos) {
      if (resposta.destroyed) return;
      resposta.write(`${JSON.stringify(evento)}\n`);
    }
  } catch (erro) {
    resposta.write(`${JSON.stringify({ tipo: 'erro', motivo: (erro as Error).message })}\n`);
  }
  resposta.end();
}

function responder(resposta: ServerResponse, status: number, dados: unknown) {
  resposta.writeHead(status, { ...SEGURANCA, 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(dados));
}

class CorpoInvalido extends Error {}

async function lerCorpo(pedido: IncomingMessage): Promise<unknown> {
  let texto = '';
  for await (const parte of pedido) {
    texto += parte;
    if (texto.length > LIMITE_DO_CORPO) throw new CorpoInvalido('Pedido grande demais.');
  }
  try {
    return JSON.parse(texto);
  } catch {
    throw new CorpoInvalido('O corpo precisa ser JSON.');
  }
}
