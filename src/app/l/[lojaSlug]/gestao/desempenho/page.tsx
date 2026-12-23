import { redirect } from "next/navigation";

/** O desempenho por período mora na Visão geral; o link antigo continua funcionando. */
export default async function Desempenho({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<Record<string, string>> }) {
  const { lojaSlug } = await params;
  const q = new URLSearchParams(await searchParams).toString();
  redirect(`/l/${lojaSlug}/gestao${q ? `?${q}` : ""}`);
}
