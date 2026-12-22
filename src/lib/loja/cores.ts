// Deriva toda a paleta de ação (botões, gradientes de hero) a partir da
// única cor que a loja escolhe — assim o lojista não precisa entender de
// paleta, só escolhe 1 cor.

function hexParaHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  switch (max) {
    case r:
      h = (g - b) / d + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / d + 2;
      break;
    default:
      h = (r - g) / d + 4;
  }
  return [h * 60, s, l];
}

function hslParaHex(h: number, s: number, l: number): string {
  if (s === 0) {
    const v = Math.round(l * 255);
    const c = v.toString(16).padStart(2, "0");
    return `#${c}${c}${c}`;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hueParaRgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const hn = h / 360;
  const r = Math.round(hueParaRgb(hn + 1 / 3) * 255);
  const g = Math.round(hueParaRgb(hn) * 255);
  const b = Math.round(hueParaRgb(hn - 1 / 3) * 255);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Reduz a luminosidade em HSL — `quantidade` de 0 (sem mudança) a 1 (preto). */
function escurecer(hex: string, quantidade: number): string {
  const [h, s, l] = hexParaHsl(hex);
  return hslParaHex(h, s, Math.max(0, l * (1 - quantidade)));
}

const TINTA = "#111216";
const SUPERFICIE_ESCURA_DE_REFERENCIA = "#ecedef"; // a superfície mais escura do tema do cliente

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre duas cores #rrggbb (1 a 21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Escurece até dar 4,5:1 sobre `fundo`. */
function legivelSobre(cor: string, fundo: string): string {
  let saida = cor;
  for (let q = 0.04; contraste(saida, fundo) < 4.5 && q <= 1; q += 0.04) saida = escurecer(cor, q);
  return saida;
}

/** Mistura com branco: 0 = a própria cor, 1 = branco. */
function clarear(hex: string, quanto: number): string {
  return `#${[1, 3, 5]
    .map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - quanto) + 255 * quanto).toString(16).padStart(2, "0"))
    .join("")}`;
}

function textoSobre(cor: string): string {
  if (contraste("#ffffff", cor) >= 4.5) return "#ffffff";
  return contraste(TINTA, cor) >= 4.5 ? TINTA : "#000000";
}

export interface TemaLoja {
  orange: string;
  orangeDeep: string;
  gradTop: string;
  gradBottom: string;
  heroTop: string;
  heroBottom: string;
  /** cor da loja como identidade (capa, logo, destaques), com contraste garantido */
  loja: string;
  lojaOn: string;
  lojaTexto: string;
  lojaSuave: string;
}

const HEX_VALIDO = /^#[0-9a-fA-F]{6}$/;

export function derivarTema(corPrimaria: string): TemaLoja {
  const base = HEX_VALIDO.test(corPrimaria) ? corPrimaria : "#ff7a00";
  return {
    orange: base,
    orangeDeep: escurecer(base, 0.15),
    gradTop: base,
    gradBottom: escurecer(base, 0.55),
    heroTop: escurecer(base, 0.1),
    heroBottom: escurecer(base, 0.65),
    loja: base,
    lojaOn: textoSobre(base),
    lojaTexto: legivelSobre(base, SUPERFICIE_ESCURA_DE_REFERENCIA),
    lojaSuave: clarear(base, 0.88),
  };
}

export function temaCssVars(tema: TemaLoja): Record<string, string> {
  return {
    "--color-orange": tema.orange,
    "--color-orange-deep": tema.orangeDeep,
    "--color-grad-top": tema.gradTop,
    "--color-grad-bottom": tema.gradBottom,
    "--color-hero-top": tema.heroTop,
    "--color-hero-bottom": tema.heroBottom,
    "--color-loja": tema.loja,
    "--color-loja-on": tema.lojaOn,
    "--color-loja-texto": tema.lojaTexto,
    "--color-loja-suave": tema.lojaSuave,
  };
}
