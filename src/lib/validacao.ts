export function emailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Formata o celular como (XX) XXXXX-XXXX (ou XXXX-XXXX pra fixo) enquanto digita. */
export function formatarCelular(valor: string): string {
  const digitos = valor.replace(/\D/g, "").slice(0, 11);
  const ddd = digitos.slice(0, 2);
  const resto = digitos.slice(2);

  if (digitos.length === 0) return "";
  if (digitos.length <= 2) return `(${ddd}`;

  const tamanhoPrimeiraParte = resto.length > 8 ? 5 : 4;
  const parte1 = resto.slice(0, tamanhoPrimeiraParte);
  const parte2 = resto.slice(tamanhoPrimeiraParte);

  return parte2 ? `(${ddd}) ${parte1}-${parte2}` : `(${ddd}) ${parte1}`;
}

export function celularValido(valor: string): boolean {
  const digitos = valor.replace(/\D/g, "");
  return digitos.length === 10 || digitos.length === 11;
}
