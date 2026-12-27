import { vibrar } from "@/lib/app/vibrar";

const cores = ["var(--color-mostarda)", "var(--color-acao)", "var(--color-sit-pronto)"];

/** Confete e um toque no aparelho quando o pedido é confirmado, uma vez só por pedido (o endereço
 * continua com ?novo=1 ao recarregar). Só enfeite: não recebe toque nem leitor de tela. */
export function festejar(pedidoId: string, onde: Element) {
  const chave = `mv-festa-${pedidoId}`;
  try {
    if (sessionStorage.getItem(chave)) return;
    sessionStorage.setItem(chave, "1");
  } catch {}
  vibrar([20, 70, 35]);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const festa = document.createElement("div");
  festa.className = "mv-festa";
  festa.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 36; i++) {
    const papel = document.createElement("span");
    // leque pra cima e pros lados; a queda é da animação
    const angulo = Math.PI * (0.08 + (0.84 * i) / 35);
    const forca = 130 + ((i * 53) % 150);
    papel.style.setProperty("--x", `${Math.round(Math.cos(angulo) * forca)}px`);
    papel.style.setProperty("--y", `${Math.round(-Math.sin(angulo) * forca)}px`);
    papel.style.setProperty("--g", `${(i % 2 ? 1 : -1) * (260 + ((i * 97) % 340))}deg`);
    papel.style.background = cores[i % cores.length];
    papel.style.animationDelay = `${(i % 6) * 30}ms`;
    festa.append(papel);
  }
  // dentro da tela do cliente, pra herdar a cor da loja
  onde.append(festa);
  setTimeout(() => festa.remove(), 1900);
}
