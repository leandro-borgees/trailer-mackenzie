"use client";

import { useState } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { AdminNav } from "@/components/ui/AdminNav";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { atualizarBrandingLojaSupabase } from "@/lib/data/loja-branding-admin";

export function LojaBrandingView({
  lojaId,
  nomeLoja,
  corPrimariaInicial,
}: {
  lojaId: string;
  nomeLoja: string;
  corPrimariaInicial: string;
}) {
  const [cor, setCor] = useState(corPrimariaInicial);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  async function salvar() {
    setSalvando(true);
    setMensagem(null);
    try {
      await atualizarBrandingLojaSupabase(lojaId, cor);
      setMensagem({ tipo: "sucesso", texto: "Cor salva! Já vale pro site inteiro da loja." });
    } catch (e) {
      console.error(e);
      setMensagem({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <PhoneShell>
      <div className="pb-28">
        <div className="flex items-start justify-between px-5 pt-5.5 pb-1.5">
          <div>
            <h1 className="font-display text-2xl font-bold">Loja</h1>
            <p className="mt-0.5 text-sm text-ink-soft">{nomeLoja}</p>
          </div>
          <AdminLogoutButton />
        </div>

        <div className="cartao-suave mx-5 mt-5 rounded-2xl p-4.5">
          <h2 className="mb-1 font-display text-[1.05rem] font-bold">Cor de destaque</h2>
          <p className="mb-4 text-[0.8rem] text-ink-soft">
            Usada nos botões, gradientes e destaques do site inteiro dessa loja.
          </p>

          <div className="flex items-center gap-4">
            <input
              type="color"
              value={cor}
              onChange={(e) => setCor(e.target.value)}
              aria-label="Cor de destaque da loja"
              className="h-14 w-14 flex-none cursor-pointer rounded-xl border border-line/70 bg-transparent p-1"
            />
            <div className="flex-1">
              <p className="text-[0.85rem] font-bold text-dark">{cor}</p>
              <button
                type="button"
                style={{ backgroundColor: cor }}
                className="mt-2 rounded-full px-4 py-2 text-[0.8rem] font-extrabold text-white"
              >
                Prévia do botão
              </button>
            </div>
          </div>

          {mensagem && (
            <p className={`mt-4 text-[0.82rem] font-bold ${mensagem.tipo === "sucesso" ? "text-green" : "text-red"}`}>
              {mensagem.texto}
            </p>
          )}

          <button
            type="button"
            onClick={salvar}
            disabled={salvando}
            className="mt-5 w-full rounded-full bg-orange py-3.5 text-center text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_rgba(242,129,30,.3)] transition-opacity disabled:opacity-60"
          >
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
      <AdminNav />
    </PhoneShell>
  );
}
