"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

// cada tela monta o seu menu: a posição anterior fica aqui pra curva ter de onde deslizar
const ultima: Record<string, number> = {};

/** Barra com um recorte que desliza até a aba ativa e um botão redondo encaixado nele.
 * O pai precisa ser `relative` e ter colunas iguais; `--i` e `--n` dizem onde parar. */
export function MenuCurvo({ menu, total, ativa, children }: { menu: string; total: number; ativa: number; children: ReactNode }) {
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
  const tem = ativa >= 0 && posicao >= 0;
  const estilo = { "--i": Math.max(posicao, 0), "--n": total } as CSSProperties;

  return (
    <>
      <span aria-hidden className="mv-curva-fundo" data-recorte={tem || undefined} style={estilo}>
        {tem && (
          <span className="mv-curva-peca">
            <b />
          </span>
        )}
      </span>
      {tem && (
        <span aria-hidden className="mv-curva-botao" style={estilo}>
          {/* a chave refaz o pulo do ícone a cada troca */}
          <span key={ativa} className="mv-curva-icone">{children}</span>
        </span>
      )}
    </>
  );
}
