import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { viewportCliente } from "@/components/cliente/viewport";
import { slugDoNext } from "@/lib/loja/slug-do-next";
import { CadastroForm } from "./CadastroForm";

export const viewport = viewportCliente;

export default async function Cadastro({ searchParams }: { searchParams: Promise<{ loja?: string; next?: string }> }) {
  const { loja: lojaSlug, next } = await searchParams;
  // Cadastro de CLIENTE precisa de uma loja; sem ela, quem quer criar conta é lojista.
  if (!lojaSlug && !next?.startsWith("/l/")) redirect("/mesaviva/assinar");
  const slug = lojaSlug ?? slugDoNext(next);
  const loja = slug ? await getLojaPorSlug(slug) : null;

  // Suspense por causa do useSearchParams dentro do form (client) — evita
  // travar a pré-renderização estática desta página.
  return (
    <Suspense fallback={null}>
      <CadastroForm loja={loja} />
    </Suspense>
  );
}
