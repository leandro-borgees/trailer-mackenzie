import { PassoConta } from "@/components/marketing/Signup";
import { lerEscolha } from "@/lib/marketing/planos";

export default async function AssinarConta({ searchParams }: { searchParams: Promise<{ plano?: string; periodo?: string }> }) {
  return <PassoConta escolha={lerEscolha(await searchParams)} />;
}
