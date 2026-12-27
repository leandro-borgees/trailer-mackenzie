import { eixoDoGesto, soltouParaFechar } from "@/lib/app/gesto";

/** Deixa `el` acompanhar o dedo: "y" puxa pra baixo (fechar), "x" puxa pra esquerda (remover).
 * Só no celular. Devolve quem desliga. Eventos nativos: o `preventDefault` do React não segura a rolagem. */
export function arrastavel(el: HTMLElement, eixo: "x" | "y", concluir: () => void) {
  let inicio: { x: number; y: number; t: number } | null = null;
  let andou = 0;

  const voltar = () => {
    if (andou) {
      el.style.transition = "transform 220ms cubic-bezier(0.34, 1.25, 0.5, 1)";
      el.style.transform = "";
      setTimeout(() => el.removeAttribute("data-arrastando"), 220);
    }
    inicio = null;
    andou = 0;
  };

  const comecar = (e: TouchEvent) => {
    inicio = null;
    andou = 0;
    if (e.touches.length !== 1 || !window.matchMedia("(max-width: 1023px)").matches) return;
    const alvo = e.target as Element;
    if (alvo.closest("input, textarea, select")) return;
    const { clientX: x, clientY: y } = e.touches[0];
    // a beirada é do "voltar" do Android
    if (eixo === "x" && (x < 24 || x > window.innerWidth - 24)) return;
    // puxar pra baixo só vale com o que está sob o dedo já no topo
    if (eixo === "y") for (let n: Element | null = alvo; n && el.contains(n); n = n.parentElement) if (n.scrollTop > 0) return;
    el.style.transition = "";
    inicio = { x, y, t: e.timeStamp };
  };

  const mover = (e: TouchEvent) => {
    if (!inicio) return;
    const dx = e.touches[0].clientX - inicio.x;
    const dy = e.touches[0].clientY - inicio.y;
    // segura a rolagem (e o "puxar pra atualizar") antes que o navegador a tome
    if (eixo === "y" && dy > 0 && dy > Math.abs(dx) && e.cancelable) e.preventDefault();
    const para = eixoDoGesto(dx, dy);
    if (!andou) {
      if (!para) return;
      if (para !== eixo || (eixo === "y" ? dy < 0 : dx > 0)) return void (inicio = null);
      el.setAttribute("data-arrastando", "");
    }
    if (e.cancelable) e.preventDefault();
    andou = Math.max(eixo === "y" ? dy : -dx, 0.01);
    el.style.transform = eixo === "y" ? `translateY(${andou}px)` : `translateX(${-andou}px)`;
  };

  const soltar = (e: TouchEvent) => {
    if (!inicio) return;
    if (soltouParaFechar(andou, e.timeStamp - inicio.t, eixo === "y" ? el.offsetHeight : el.offsetWidth)) {
      inicio = null;
      andou = 0;
      // o transform fica: a saída continua de onde o dedo parou
      concluir();
    } else voltar();
  };

  el.addEventListener("touchstart", comecar, { passive: true });
  el.addEventListener("touchmove", mover, { passive: false });
  el.addEventListener("touchend", soltar);
  el.addEventListener("touchcancel", voltar);
  return () => {
    el.removeEventListener("touchstart", comecar);
    el.removeEventListener("touchmove", mover);
    el.removeEventListener("touchend", soltar);
    el.removeEventListener("touchcancel", voltar);
  };
}
