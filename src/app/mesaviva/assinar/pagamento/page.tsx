import { PassoPagamento } from "@/components/marketing/Signup";
import { lerEscolha } from "@/lib/marketing/planos";

export default async function AssinarPagamento({ searchParams }: { searchParams: Promise<{ plano?: string; periodo?: string }> }) {
  return <PassoPagamento escolha={lerEscolha(await searchParams)} />;
}
