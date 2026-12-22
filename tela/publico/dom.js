const SVG = 'http://www.w3.org/2000/svg';

/** Cria um elemento. Texto entra sempre como texto, nunca como HTML. */
export const criar = (nome, atributos, ...filhos) => montar(document.createElement(nome), atributos, filhos);
export const desenhar = (nome, atributos, ...filhos) => montar(document.createElementNS(SVG, nome), atributos, filhos);

function montar(elemento, atributos = {}, filhos) {
  for (const [nome, valor] of Object.entries(atributos)) {
    if (nome.startsWith('ao')) elemento.addEventListener(nome.slice(2), valor);
    else if (valor === true) elemento.setAttribute(nome, '');
    else if (valor !== false && valor != null) elemento.setAttribute(nome, valor);
  }
  elemento.append(...filhos.flat().filter((filho) => filho != null && filho !== false));
  return elemento;
}

export const achar = (seletor) => document.querySelector(seletor);

export const numero = (valor, casas = 2) => valor.toLocaleString('pt-BR', { maximumFractionDigits: casas });
export const dia = (texto) => new Date(texto.length === 10 ? `${texto}T12:00:00` : texto).toLocaleDateString('pt-BR');
export const contar = (quantos, um, varios) => `${quantos === 0 ? 'nenhum' : numero(quantos)} ${quantos === 1 || quantos === 0 ? um : varios}`;
