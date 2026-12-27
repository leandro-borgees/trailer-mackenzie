/** Deixa no lugar da linha removida uma cópia que desliza e some. Não recebe toque nem leitor de tela. */
export function despedir(linha: HTMLElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = linha.getBoundingClientRect();
  const copia = document.createElement("div");
  copia.className = "mv-despedida tema-cliente";
  copia.setAttribute("aria-hidden", "true");
  copia.inert = true;
  Object.assign(copia.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px` });
  copia.append(...Array.from(linha.cloneNode(true).childNodes));
  // dentro da mesma árvore, para herdar a cor da loja
  linha.closest("section, aside")?.append(copia);
  setTimeout(() => copia.remove(), 260);
}
