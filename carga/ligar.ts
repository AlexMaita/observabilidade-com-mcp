import { DEFEITOS, type Defeito } from '../api/defeitos.ts';
import { rodarCarga, type Versao } from './carga.ts';

// npm run carga -- <defeito> [corrigida]
const [defeito, versao = 'com-defeito'] = process.argv.slice(2) as [Defeito, Versao?];
if (!DEFEITOS.includes(defeito) || !['com-defeito', 'corrigida'].includes(versao)) {
  console.error(`Uso: npm run carga -- <${DEFEITOS.join('|')}> [corrigida]`);
  process.exit(1);
}
const { janela, respostas } = await rodarCarga({
  api: process.env.API_URL ?? 'http://127.0.0.1:4274',
  fornecedor: process.env.FORNECEDOR_URL ?? 'http://127.0.0.1:4279',
  defeito,
  versao,
  semente: Date.now() % 100_000,
  avisar: console.log,
}).catch(() => {
  console.error('A API não respondeu. Ligue a pilha com "npm run pilha".');
  process.exit(1);
});
console.table(respostas);
console.log(`Janela: ${janela.inicio} até ${janela.fim}`);
