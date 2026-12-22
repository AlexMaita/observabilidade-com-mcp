import { criarApi } from './app.ts';
import { abrirBanco, observarConexoes, prepararBanco } from './banco.ts';
import { lerConfiguracao } from './configuracao.ts';
import { voltasPara } from './rotas/comprovante.ts';

// Mais que o prazo das outras rotas: quem estiver no meio de um pedido passa do prazo.
const DURACAO_DO_SELO_MS = 1100;

const { PORTA_DA_API, ENDERECO_DA_API, BANCO_URL, FORNECEDOR_URL } = lerConfiguracao(process.env);
const banco = abrirBanco(BANCO_URL);
await prepararBanco(banco);
observarConexoes(banco);

const api = criarApi({ banco, fornecedor: FORNECEDOR_URL, voltasDoSelo: voltasPara(DURACAO_DO_SELO_MS) });
await api.listen({ port: PORTA_DA_API, host: ENDERECO_DA_API });
