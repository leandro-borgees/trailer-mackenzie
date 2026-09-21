"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { criarLojaSupabase } from "@/lib/data/lojas-admin";

function slugify(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function NovaLoja() {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEditadoManualmente, setSlugEditadoManualmente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  function onNomeChange(valor: string) {
    setNome(valor);
    if (!slugEditadoManualmente) setSlug(slugify(valor));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const slugFinal = slugify(slug);
    if (!nome.trim() || !slugFinal) {
      setErro("Preencha o nome e o endereço da loja.");
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      await criarLojaSupabase(nome.trim(), slugFinal);
      router.push("/super-admin");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra criar a loja. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <PhoneShell>
      <div className="pb-10">
        <div className="px-5 pt-4.5 pb-1">
          <TopBackButton href="/super-admin" variant="inline" />
        </div>
        <div className="px-5 pt-3 pb-5">
          <h1 className="font-display text-2xl font-bold">Nova loja</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Cadastro manual — o lojista ainda não se cadastra sozinho.</p>
        </div>

        <form onSubmit={handleSubmit} className="cartao-suave mx-5 rounded-2xl p-4.5" noValidate>
          <label htmlFor="nome" className="mb-1.5 block text-[0.78rem] font-bold text-ink-soft">
            Nome da loja
          </label>
          <input
            id="nome"
            value={nome}
            onChange={(e) => onNomeChange(e.target.value)}
            placeholder="Ex: Pizzaria do João"
            className="w-full rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.92rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
          />

          <label htmlFor="slug" className="mt-3.5 mb-1.5 block text-[0.78rem] font-bold text-ink-soft">
            Endereço (/l/&lt;slug&gt;)
          </label>
          <input
            id="slug"
            value={slug}
            onChange={(e) => {
              setSlugEditadoManualmente(true);
              setSlug(e.target.value);
            }}
            placeholder="pizzaria-do-joao"
            className="w-full rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.92rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
          />
          <p className="mt-1.5 text-[0.74rem] text-ink-soft">Só letras minúsculas, números e hífen. Não dá pra mudar depois.</p>

          {erro && <p className="mt-3 text-[0.8rem] text-red">{erro}</p>}

          <button
            type="submit"
            disabled={enviando}
            className="mt-4 w-full rounded-full bg-orange py-3.5 font-body text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(217,105,14,.5)] disabled:opacity-60 disabled:shadow-none"
          >
            {enviando ? "Criando..." : "Criar loja"}
          </button>
        </form>
      </div>
    </PhoneShell>
  );
}
