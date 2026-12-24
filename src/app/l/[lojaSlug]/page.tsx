import { redirect } from "next/navigation";

export default async function Loja({ params }: { params: Promise<{ lojaSlug: string }> }) {
  redirect(`/l/${(await params).lojaSlug}/cardapio`);
}
