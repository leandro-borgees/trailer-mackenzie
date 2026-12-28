"use client";

import { useEffect, useRef } from "react";

/** Guarda o passo do assistente em `?chave=n`: o Voltar do navegador volta um passo sem perder o
 * que foi digitado (o estado continua na tela). Devolve `sair`, para fechar pelo botão. */
export function usePassoNaUrl(chave: string, aberto: boolean, passo: number, irPara: (n: number) => void, fechar: () => void) {
  const profundidade = useRef(0);
  const refs = useRef({ irPara, fechar });
  useEffect(() => {
    refs.current = { irPara, fechar };
  });
  const ler = () => new URL(window.location.href).searchParams.get(chave);

  useEffect(() => {
    if (!aberto || ler() === String(passo)) return;
    const url = new URL(window.location.href);
    url.searchParams.set(chave, String(passo));
    window.history.pushState(null, "", url);
    profundidade.current += 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ler` só depende da chave
  }, [aberto, passo, chave]);

  useEffect(() => {
    if (!aberto) return;
    const voltou = () => {
      const v = ler();
      profundidade.current = Math.max(0, profundidade.current - 1);
      if (v === null) refs.current.fechar();
      else refs.current.irPara(Number(v));
    };
    window.addEventListener("popstate", voltou);
    return () => window.removeEventListener("popstate", voltou);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, chave]);

  return function sair() {
    refs.current.fechar();
    if (ler() === null) return;
    if (profundidade.current > 0) window.history.go(-profundidade.current);
    else {
      const url = new URL(window.location.href);
      url.searchParams.delete(chave);
      window.history.replaceState(null, "", url);
    }
    profundidade.current = 0;
  };
}
