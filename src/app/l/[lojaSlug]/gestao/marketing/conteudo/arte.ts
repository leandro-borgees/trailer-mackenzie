import { derivarTema } from "@/lib/loja/cores";

// Desenha a arte do post no canvas do navegador, com a foto e o preço reais do produto.
export interface Arte {
  formato: "feed" | "story";
  chamada: string;
  nome: string;
  preco: string;
  precoAntigo: string | null;
  loja: string;
  cor: string;
  foto: HTMLImageElement | null;
}

export const TAMANHOS = { feed: [1080, 1350], story: [1080, 1920] } as const;

/** Quebra o texto em até `max` linhas que caibam na largura; a última ganha reticências. */
function linhas(ctx: CanvasRenderingContext2D, texto: string, largura: number, max: number) {
  const saida: string[] = [];
  let atual = "";
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (ctx.measureText(tentativa).width <= largura || !atual) atual = tentativa;
    else {
      saida.push(atual);
      atual = palavra;
    }
  }
  if (atual) saida.push(atual);
  if (saida.length > max) return [...saida.slice(0, max - 1), `${saida[max - 1]}…`];
  return saida;
}

/** Poppins (--font-marca) para o canvas; quem desenha precisa esperar a fonte carregar. */
export function familiaDaArte(el: Element) {
  const marca = getComputedStyle(el).getPropertyValue("--font-marca").trim();
  return `${marca ? `${marca}, ` : ""}system-ui, "Segoe UI", Roboto, sans-serif`;
}

export function desenhar(canvas: HTMLCanvasElement, a: Arte) {
  const [w, h] = TAMANHOS[a.formato];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const marca = familiaDaArte(canvas);
  const fonte = (peso: number, px: number) => `${peso} ${px}px ${marca}`;

  // fundo claro e texto escuro; a cor da loja fica na chamada e no rodapé
  const texto = "#2b1a11";
  const sobreCor = derivarTema(a.cor).lojaOn;
  ctx.fillStyle = "#fffaf1";
  ctx.fillRect(0, 0, w, h);

  // sem foto o texto sobe e ocupa o meio, com a inicial do produto no lugar da imagem
  const alturaFoto = Math.round(h * (a.foto ? 0.58 : 0.48));
  if (a.foto) {
    // corta a foto para preencher o espaço, sem esticar
    const escala = Math.max(w / a.foto.width, alturaFoto / a.foto.height);
    const [lw, lh] = [a.foto.width * escala, a.foto.height * escala];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, alturaFoto);
    ctx.clip();
    ctx.drawImage(a.foto, (w - lw) / 2, (alturaFoto - lh) / 2, lw, lh);
    ctx.restore();
  } else {
    const [cy, raio] = [alturaFoto * 0.55, 170];
    ctx.fillStyle = a.cor;
    ctx.beginPath();
    ctx.arc(w / 2, cy, raio, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = sobreCor;
    ctx.textAlign = "center";
    ctx.font = fonte(800, 170);
    ctx.fillText(a.nome.trim().charAt(0).toUpperCase(), w / 2, cy + 60);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  if (a.chamada) {
    ctx.font = fonte(800, 46);
    const largura = Math.min(ctx.measureText(a.chamada.toUpperCase()).width + 80, w - 80);
    ctx.fillStyle = a.cor;
    ctx.beginPath();
    ctx.roundRect((w - largura) / 2, alturaFoto - 46, largura, 92, 46);
    ctx.fill();
    ctx.fillStyle = sobreCor;
    ctx.fillText(a.chamada.toUpperCase(), w / 2, alturaFoto + 16, w - 160);
  }

  const resto = h - alturaFoto;
  ctx.fillStyle = texto;
  ctx.font = fonte(800, 72);
  let y = alturaFoto + resto * 0.27;
  for (const l of linhas(ctx, a.nome, w - 120, 2)) {
    ctx.fillText(l, w / 2, y, w - 100);
    y += 82;
  }
  if (a.precoAntigo) {
    ctx.font = fonte(500, 44);
    const t = `de ${a.precoAntigo}`;
    ctx.fillText(t, w / 2, y + 4);
    const lw = ctx.measureText(t).width;
    ctx.fillRect((w - lw) / 2, y - 10, lw, 4);
    y += 64;
  }
  if (a.preco) {
    ctx.font = fonte(800, 110);
    ctx.fillText(a.preco, w / 2, y + 62);
  }
  ctx.fillStyle = a.cor;
  ctx.fillRect(0, h - 100, w, 100);
  ctx.fillStyle = sobreCor;
  ctx.font = fonte(700, 36);
  ctx.fillText(`Peça online · ${a.loja}`, w / 2, h - 37, w - 100);
}
