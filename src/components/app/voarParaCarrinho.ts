/** Bolinha que sai do botão tocado e cai no carrinho do menu. Só enfeite: sem alvo ou com
 * "reduzir movimento", não faz nada. */
export function voarParaCarrinho(origem: Element) {
  const alvo = [...document.querySelectorAll("[data-alvo-carrinho]")].find((el) => el.getClientRects().length > 0);
  if (!alvo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const de = origem.getBoundingClientRect();
  const para = alvo.getBoundingClientRect();
  const bolinha = document.createElement("span");
  bolinha.className = "mv-voadora";
  bolinha.style.left = `${de.left + de.width / 2 - 10}px`;
  bolinha.style.top = `${de.top + de.height / 2 - 10}px`;
  document.body.append(bolinha);
  const dx = para.left + para.width / 2 - (de.left + de.width / 2);
  const dy = para.top + para.height / 2 - (de.top + de.height / 2);
  bolinha.animate(
    [
      { transform: "translate(0,0) scale(1)" },
      { transform: `translate(${dx * 0.55}px, ${Math.min(dy * 0.2, -60)}px) scale(1.15)`, offset: 0.4 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.4)`, opacity: 0.6 },
    ],
    { duration: 520, easing: "cubic-bezier(0.45, 0, 0.55, 1)" },
  ).onfinish = () => bolinha.remove();
}
