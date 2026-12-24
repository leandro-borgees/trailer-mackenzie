import { redirect } from "next/navigation";

/** Canais e despesas moram no Financeiro; o link antigo continua funcionando. */
export default async function RelatorioFinanceiro({ params }: { params: Promise<{ lojaSlug: string }> }) {
  redirect(`/l/${(await params).lojaSlug}/gestao/financas`);
}
