"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthShell, linkConta, tituloConta } from "@/components/ui/AuthShell";
import { PasswordInput } from "@/components/marketing/PasswordInput";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { cn } from "@/lib/cn";
import { formatarCelular } from "@/lib/validacao";

const campoInicial = {
  nome: "",
  sobrenome: "",
  email: "",
  celular: "",
  senha: "",
  negocio: "",
  cep: "",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
};

function slugify(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function CriarContaForm() {
  const router = useRouter();
  const [f, setF] = useState(campoInicial);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Preenche rua/bairro/cidade pelo CEP (ViaCEP, só o CEP é enviado).
  async function buscarCep() {
    const cep = f.cep.replace(/\D/g, "");
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await r.json();
      if (j.erro) return;
      setF((v) => ({
        ...v,
        logradouro: v.logradouro || j.logradouro || "",
        bairro: v.bairro || j.bairro || "",
        cidade: j.localidade || v.cidade,
        uf: j.uf || v.uf,
      }));
    } catch {
      // sem internet/serviço fora: a pessoa preenche na mão
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const r = await fetch("/api/criar-conta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(f),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(json.jaTemConta ? "Esse e-mail já tem conta. Entre na sua conta." : (json.error ?? "Não deu pra criar a conta."));
        return;
      }
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.senha });
      if (error) {
        router.push("/entrar");
        return;
      }
      router.push(`/l/${json.slug}/gestao`);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const input = (chave: keyof typeof f, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement>, className?: string) => (
    <label className={cn("block text-sm font-bold", className)}>
      <span className="mb-2 block">{rotulo}</span>
      <Input
        className="h-12 rounded-lg text-base sm:text-base"
        value={f[chave]}
        onChange={(e) => setF({ ...f, [chave]: chave === "celular" ? formatarCelular(e.target.value) : e.target.value })}
        required
        {...props}
      />
    </label>
  );

  return (
    <AuthShell nav>
      <form onSubmit={enviar} noValidate>
        <h1 className={tituloConta}>Crie sua conta.</h1>
        <p className="mt-2 text-admin-muted-foreground">Leva dois minutos. Depois é só montar o cardápio.</p>
        <div className="mt-6 grid grid-cols-2 gap-4">
          {input("nome", "Nome", { autoComplete: "given-name" })}
          {input("sobrenome", "Sobrenome", { autoComplete: "family-name" })}
          {input("email", "E-mail", { type: "email", autoComplete: "email" }, "col-span-2")}
          {input("celular", "Celular com DDD", { type: "tel", autoComplete: "tel" }, "col-span-2")}
          <div className="col-span-2">
            <Label htmlFor="senha" className="text-sm font-bold">Crie uma senha</Label>
            <PasswordInput
              id="senha"
              placeholder="Mínimo de 6 caracteres"
              value={f.senha}
              onChange={(v) => setF({ ...f, senha: v })}
              autoComplete="new-password"
              minLength={6}
            />
          </div>
          <div className="col-span-2">
            {input("negocio", "Nome do seu negócio", { placeholder: "Ex.: Lanchonete da Praça" })}
            <p className="mt-2 rounded-lg bg-admin-muted px-3 py-2 text-sm break-all">
              Esse nome vira o link do seu cardápio: <strong>teifood.com.br/l/{slugify(f.negocio) || "…"}</strong>
            </p>
          </div>
          <div className="col-span-2 mt-1 text-sm font-bold">Endereço</div>
          <div className="col-span-2 sm:w-40">
            {input("cep", "CEP", { placeholder: "00000-000", inputMode: "numeric", onBlur: buscarCep })}
          </div>
          <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_6rem] gap-4">
            {input("logradouro", "Rua / Avenida", {})}
            {input("numero", "Número", {})}
          </div>
          {input("complemento", "Complemento", { required: false })}
          {input("bairro", "Bairro", {})}
          <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_6rem] gap-4">
            {input("cidade", "Cidade", {})}
            {input("uf", "UF", { maxLength: 2 })}
          </div>
        </div>
        {erro && <p role="alert" className="mt-3 text-sm font-semibold text-sit-erro">{erro}</p>}
        <Button type="submit" disabled={enviando} className="mt-6 h-12 w-full rounded-lg text-base">
          {enviando ? "Criando..." : "Criar conta"}
        </Button>
        <p className="mt-4 text-center text-sm text-admin-muted-foreground">
          Já tem conta? <Link href="/entrar" className={linkConta}>Entre</Link>
        </p>
      </form>
    </AuthShell>
  );
}
