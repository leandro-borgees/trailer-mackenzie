"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { useInstalacao } from "@/lib/app/instalacao-client";
import { conviteSilenciado, manifestDoConvite } from "@/lib/app/instalacao";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { cn } from "@/lib/cn";

const semAssinatura = () => () => {};

function lerDispensa(chave: string): number | null {
  try {
    const v = localStorage.getItem(`app-convite:${chave}`);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

/** Convite pra instalar o site como app. `fixo` = item permanente, sem "Agora não".
 * `chave` começando com "painel:" é o app do lojista. */
export function ConviteInstalar({
  chave,
  fixo = false,
  rotuloBotao = "Instalar",
  className,
}: {
  chave: string;
  fixo?: boolean;
  rotuloBotao?: string;
  className?: string;
}) {
  const { ambiente, podeInstalar, eventoDeOutro, instalar } = useInstalacao(manifestDoConvite(chave));
  const painel = chave.startsWith("painel:");
  const silenciado = useSyncExternalStore(semAssinatura, () => conviteSilenciado(lerDispensa(chave), Date.now()), () => true);
  const [dispensado, setDispensado] = useState(false);
  const [convidado, setConvidado] = useState(false);

  // no iPhone o app instalado pode não herdar a sessão: quem pediu sem conta não entra de novo
  useEffect(() => {
    if (painel || ambiente !== "ios" || !isSupabaseConfigured) return;
    void import("@/lib/supabase/client").then(async ({ createClient }) => {
      const { data } = await createClient().auth.getUser();
      setConvidado(data.user?.is_anonymous === true);
    });
  }, [painel, ambiente]);

  if (!ambiente || ambiente === "instalado") return null;
  if (!fixo && (silenciado || dispensado)) return null;

  const texto = podeInstalar
    ? painel
      ? "Instale o painel e abra a loja com um toque."
      : "Instale o app e peça de novo com um toque."
    : ambiente === "ios"
      ? "No iPhone ou iPad: toque em Compartilhar e depois em Adicionar à Tela de Início."
      : ambiente === "embutido"
        ? "Para instalar, abra este link no Chrome ou no Safari."
        : fixo || painel || eventoDeOutro
          ? "Abra o menu do navegador e toque em Instalar app."
          : null;
  if (!texto) return null;

  function dispensar() {
    setDispensado(true);
    try {
      localStorage.setItem(`app-convite:${chave}`, String(Date.now()));
    } catch {
      // sem armazenamento: some só até recarregar
    }
  }

  return (
    <div className={cn(cartao, "p-4", className)}>
      <p className="text-[0.9rem] font-bold">{texto}</p>
      {convidado && <p className="mt-1 text-[0.8rem] text-ink-soft">Este pedido continua aqui no navegador; o app instalado pode não mostrá-lo.</p>}
      {(podeInstalar || !fixo) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {podeInstalar && (
            <button type="button" onClick={() => void instalar()} className={cn(botaoPrincipal, "min-h-11")}>
              {rotuloBotao}
            </button>
          )}
          {!fixo && (
            <button type="button" onClick={dispensar} className={cn(botaoSecundario, "min-h-11")}>
              Agora não
            </button>
          )}
        </div>
      )}
    </div>
  );
}
