"use client";

import { useEffect, useState, type CSSProperties } from "react";

// cada tela monta o seu menu: a posição anterior fica aqui pra bolinha ter de onde deslizar
const ultima: Record<string, number> = {};

/** Fundo da barra flutuante e a bolinha que desliza até a aba ativa. Os ícones ficam por cima, no pai,
 * que precisa ser `relative` e ter colunas iguais. */
export function MenuBarra({ menu, total, ativa }: { menu: string; total: number; ativa: number }) {
  const [posicao, setPosicao] = useState(() => (typeof window === "undefined" ? ativa : (ultima[menu] ?? ativa)));
  useEffect(() => {
    ultima[menu] = ativa;
    // dois quadros: o navegador precisa pintar a posição antiga antes de transicionar
    let segundo = 0;
    const primeiro = requestAnimationFrame(() => {
      segundo = requestAnimationFrame(() => setPosicao(ativa));
    });
    return () => {
      cancelAnimationFrame(primeiro);
      cancelAnimationFrame(segundo);
    };
  }, [menu, ativa]);
  const estilo = { "--i": Math.max(posicao, 0), "--n": total } as CSSProperties;

  return (
    <>
      <span aria-hidden className="mv-barra-fundo" />
      {ativa >= 0 && posicao >= 0 && (
        <span aria-hidden className="mv-barra-bola" style={estilo}>
          {/* a chave refaz o pulo a cada troca */}
          <span key={ativa} />
        </span>
      )}
    </>
  );
}
