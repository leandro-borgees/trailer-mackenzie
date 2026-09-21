import { Suspense } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { CadastroForm } from "./CadastroForm";

export default async function Cadastro({ searchParams }: { searchParams: Promise<{ loja?: string }> }) {
  const { loja: lojaSlug } = await searchParams;
  const loja = lojaSlug ? await getLojaPorSlug(lojaSlug) : null;

  // Suspense por causa do useSearchParams dentro do form (client) — evita
  // travar a pré-renderização estática desta página.
  return (
    <Suspense fallback={null}>
      <CadastroForm loja={loja} />
    </Suspense>
  );
}
