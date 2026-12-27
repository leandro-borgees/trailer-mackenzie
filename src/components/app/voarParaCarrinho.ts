import { vibrar } from "@/lib/app/vibrar";

/** A foto do item sai do lugar, faz um arco e cai no carrinho do menu, que só pula quando ela
 * chega. Só enfeite: sem alvo, sem foto ou com "reduzir movimento", nada voa. */
export function voarParaCarrinho(origem: Element) {
  vibrar();
  const alvo = [...document.querySelectorAll<HTMLElement>("[data-alvo-carrinho]")].find((el) => el.getClientRects().length > 0);
  if (!alvo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const chegou = () => alvo.animate([{ scale: 1 }, { scale: 1.45 }, { scale: 0.9 }, { scale: 1 }], { duration: 420, easing: "ease-out" });

  const foto = (origem.closest("dialog")?.querySelector<HTMLImageElement>(".mv-foto-folha img") ?? origem.closest("article")?.querySelector("img")) || null;
  if (!foto?.complete || !foto.naturalWidth) return void chegou();

  // mede antes de o estado mudar e a folha fechar
  const r = foto.getBoundingClientRect();
  const visivel = r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  const de = visivel ? r : origem.getBoundingClientRect();
  const lado = Math.min(de.width, de.height, 180);
  const x0 = de.left + de.width / 2 - lado / 2;
  const y0 = de.top + de.height / 2 - lado / 2;
  const fim = alvo.getBoundingClientRect();
  const dx = fim.left + fim.width / 2 - (x0 + lado / 2);
  const dy = fim.top + fim.height / 2 - (y0 + lado / 2);

  // popover: fica por cima até da folha do produto (que é um dialog modal)
  const caixa = document.createElement("div");
  caixa.popover = "manual";
  caixa.className = "mv-voo";
  Object.assign(caixa.style, { left: `${x0}px`, top: `${y0}px`, width: `${lado}px`, height: `${lado}px` });
  const imagem = document.createElement("img");
  imagem.src = foto.currentSrc || foto.src;
  imagem.alt = "";
  caixa.append(imagem);
  document.body.append(caixa);
  caixa.showPopover?.();

  // X e Y com curvas diferentes é o que faz o arco
  const tempo = 720;
  const escala = 34 / lado;
  caixa.animate([{ transform: "translateX(0)" }, { transform: `translateX(${dx}px)` }], { duration: tempo, easing: "cubic-bezier(0.3, 0, 0.7, 1)", fill: "forwards" });
  imagem.animate(
    [
      { transform: "translateY(0) scale(1) rotate(0deg)", borderRadius: "16px" },
      { transform: `translateY(${Math.min(-70, dy * 0.12)}px) scale(${Math.max(escala * 2.4, 0.55)}) rotate(-10deg)`, borderRadius: "50%", offset: 0.35, easing: "cubic-bezier(0.55, 0, 0.85, 0.5)" },
      { transform: `translateY(${dy}px) scale(${escala}) rotate(14deg)`, borderRadius: "50%" },
    ],
    { duration: tempo, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)", fill: "forwards" },
  ).onfinish = () => {
    caixa.remove();
    chegou();
  };
}
