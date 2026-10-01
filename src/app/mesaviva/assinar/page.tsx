import { PassoPlano } from "@/components/marketing/Signup";
import { lerEscolha } from "@/lib/marketing/planos";

export default async function Assinar({ searchParams }: { searchParams: Promise<{ plano?: string; periodo?: string }> }) {
  return <PassoPlano escolha={lerEscolha(await searchParams)} />;
}
