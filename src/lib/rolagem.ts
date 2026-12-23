/** Ref de uma faixa com rolagem horizontal: marca `data-tem-mais` enquanto há conteúdo escondido à
 * direita, e o CSS (.mv-rolagem-x) esmaece a borda. */
export function marcarRolagem(el: HTMLElement | null) {
  if (!el) return;
  const conferir = () => el.toggleAttribute("data-tem-mais", el.scrollWidth - el.clientWidth - el.scrollLeft > 8);
  const observador = new ResizeObserver(conferir);
  observador.observe(el);
  el.addEventListener("scroll", conferir, { passive: true });
  conferir();
  return () => {
    observador.disconnect();
    el.removeEventListener("scroll", conferir);
  };
}
