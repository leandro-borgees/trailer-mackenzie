import { flushSync } from "react-dom";

/** No celular, a foto do cartão cresce até virar a foto da folha (e volta ao fechar).
 * Sem suporte, no computador ou com "reduzir movimento", só muda a tela. */
export function comFotoCompartilhada(origem: HTMLElement | null, mudar: () => void, destino: () => HTMLElement | null) {
  const anima = window.matchMedia("(max-width: 1023px) and (prefers-reduced-motion: no-preference)").matches;
  if (!origem || !anima || !document.startViewTransition) return mudar();
  const foto = origem.querySelector("img");
  const raiz = document.documentElement;
  let chegada: HTMLElement | null = null;
  origem.style.viewTransitionName = "mv-foto";
  const sentido = origem.classList.contains("mv-foto-cartao") ? "mv-folha-abre" : "mv-folha-fecha";
  raiz.classList.add("mv-folha-vt", sentido);
  const transicao = document.startViewTransition(() => {
    origem.style.viewTransitionName = "";
    flushSync(mudar);
    chegada = destino();
    if (!chegada) return;
    chegada.style.viewTransitionName = "mv-foto";
    chegada.closest("dialog")?.classList.add("mv-sem-entrada");
    // enquanto a foto grande baixa, fica a do cartão (já está no aparelho)
    if (foto) chegada.style.backgroundImage = `url("${foto.currentSrc || foto.src}")`;
    chegada.style.backgroundSize = "cover";
    chegada.style.backgroundPosition = "center";
  });
  transicao.finished.finally(() => {
    raiz.classList.remove("mv-folha-vt", sentido);
    if (chegada) chegada.style.viewTransitionName = "";
  });
}
