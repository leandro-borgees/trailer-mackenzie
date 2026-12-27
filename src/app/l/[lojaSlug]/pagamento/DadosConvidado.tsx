"use client";

import { useState } from "react";
import { botaoPrincipal, campoTexto } from "@/components/cliente/botoes";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { separarNome } from "@/lib/auth/convidado";
import { celularValido, emailValido, formatarCelular } from "@/lib/validacao";
import { cn } from "@/lib/cn";

export type Convidado = { nome: string; sobrenome: string; celular: string; email: string };

/** Os três dados que um pedido precisa de quem não tem conta. `onEnviar` devolve o erro, se houver. */
export function DadosConvidado({ onEnviar, onEntrar, onFechar }: { onEnviar: (d: Convidado) => Promise<string | null>; onEntrar: () => void; onFechar: () => void }) {
  const [nome, setNome] = useState("");
  const [celular, setCelular] = useState("");
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return setErro("Digite seu nome.");
    if (!celularValido(celular)) return setErro("Digite um celular válido, com DDD.");
    if (!emailValido(email)) return setErro("Digite um e-mail válido.");
    setErro("");
    setEnviando(true);
    const falha = await onEnviar({ ...separarNome(nome), celular: celular.trim(), email: email.trim() });
    setEnviando(false);
    if (falha) setErro(falha);
  }

  const campo = (id: string, rotulo: React.ReactNode, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label htmlFor={id} className="block text-left text-[0.82rem] font-bold">
      {rotulo}
      <input id={id} {...props} className={cn(campoTexto, "mt-1 w-full font-normal")} />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-dark/50 lg:items-center" onClick={onFechar}>
      <form
        role="dialog"
        aria-labelledby="convidado-titulo"
        noValidate
        onSubmit={enviar}
        onClick={(e) => e.stopPropagation()}
        className="animate-rise max-h-[92dvh] w-full max-w-[480px] overflow-y-auto rounded-t-[22px] bg-card px-6 pt-6 pb-[calc(20px+env(safe-area-inset-bottom))] lg:rounded-[22px]"
      >
        <h2 id="convidado-titulo" className="font-display text-xl font-bold">Seus dados</h2>
        <p className="mt-1 text-[0.85rem] text-ink-soft">Não precisa criar conta.</p>
        <div className="mt-4 space-y-3">
          {campo("convidado-nome", "Nome", { value: nome, onChange: (e) => setNome(e.target.value), autoComplete: "name", maxLength: 80 })}
          {campo("convidado-celular", <span className="flex items-center gap-1.5"><ChannelLogo origem="whatsapp" altura={16} />WhatsApp</span>, { type: "tel", value: celular, onChange: (e) => setCelular(formatarCelular(e.target.value)), autoComplete: "tel", placeholder: "(11) 99999-9999" })}
          {campo("convidado-email", "E-mail (para o comprovante)", { type: "email", value: email, onChange: (e) => setEmail(e.target.value), autoComplete: "email", maxLength: 120 })}
        </div>
        {erro && (
          <p role="alert" className="mt-3 rounded-mv bg-sit-erro-suave px-3 py-2.5 text-[0.85rem] font-bold text-sit-erro">
            {erro}
          </p>
        )}
        <button type="submit" disabled={enviando} className={cn(botaoPrincipal, "mt-4 w-full rounded-(--mv-raio) bg-mv-primario hover:brightness-110")}>
          {enviando ? "Um instante..." : "Continuar para o pagamento"}
        </button>
        <button type="button" onClick={onEntrar} className="mt-2 min-h-11 w-full text-[0.85rem] font-bold text-acao">
          Já tenho conta: entrar
        </button>
      </form>
    </div>
  );
}
