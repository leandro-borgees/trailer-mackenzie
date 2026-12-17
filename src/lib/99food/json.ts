// A 99Food usa ids de 64 bits como número no JSON. `JSON.parse` arredonda esses números,
// então todo inteiro com 16 dígitos ou mais (fora de string) vira string antes do parse.
export function parseJson99(texto: string): unknown {
  let saida = "";
  let i = 0;
  let emString = false;
  while (i < texto.length) {
    const c = texto[i];
    if (emString) {
      if (c === "\\") {
        saida += texto.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === '"') emString = false;
      saida += c;
      i++;
    } else if (c === '"') {
      emString = true;
      saida += c;
      i++;
    } else if (c === "-" || (c >= "0" && c <= "9")) {
      const m = /-?\d+(\.\d+)?([eE][+-]?\d+)?/y;
      m.lastIndex = i;
      const achado = m.exec(texto);
      if (!achado) {
        saida += c;
        i++;
        continue;
      }
      const n = achado[0];
      saida += /^-?\d{16,}$/.test(n) ? `"${n}"` : n;
      i += n.length;
    } else {
      saida += c;
      i++;
    }
  }
  return JSON.parse(saida);
}
