"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { SuperAdminShell } from "../SuperAdminShell";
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
    <SuperAdminShell ativa="nova">
      <div className="space-y-4">
        <Link href="/super-admin" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-admin-muted-foreground no-underline hover:text-admin-foreground">
          <ArrowLeft className="size-4" /> Lojas
        </Link>
        <PageHeader title="Nova loja" description="Cadastro manual — o lojista ainda não se cadastra sozinho." />
        <Panel>
          <PanelHeader title="Dados da loja" />
          <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-5">
            <div className="grid items-start gap-5 md:grid-cols-2">
            <div>
            <Label htmlFor="nome" className="block text-sm font-bold">Nome da loja</Label>
            <Input id="nome" value={nome} onChange={(e) => onNomeChange(e.target.value)} placeholder="Ex: Pizzaria do João" className="mt-2 h-12 text-base sm:text-base" />
            </div>

            <div>
            <Label htmlFor="slug" className="block text-sm font-bold">Endereço (/l/&lt;slug&gt;)</Label>
            <Input
              id="slug"
              value={slug}
              onChange={(e) => {
                setSlugEditadoManualmente(true);
                setSlug(e.target.value);
              }}
              placeholder="pizzaria-do-joao"
              className="mt-2 h-12 text-base sm:text-base"
            />
            <p className="mt-2 rounded-lg bg-admin-muted px-3 py-2 text-sm break-all">
              Fica em <strong>/l/{slugify(slug) || "…"}</strong>
            </p>
            <p className="mt-1.5 text-xs text-admin-muted-foreground">Só letras minúsculas, números e hífen. Não dá pra mudar depois.</p>
            </div>
            </div>

            {erro && <p role="alert" className="mt-3 text-sm font-semibold text-sit-erro">{erro}</p>}

            <Button type="submit" disabled={enviando} className="mt-5 h-12 w-full text-base sm:w-auto sm:min-w-48">
              {enviando ? "Criando..." : "Criar loja"}
            </Button>
          </form>
        </Panel>
      </div>
    </SuperAdminShell>
  );
}
