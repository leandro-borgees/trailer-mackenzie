import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getLojaWhatsapp } from "@/lib/data/whatsapp";
import { WhatsappView } from "./WhatsappView";

export default async function GestaoWhatsapp({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const config = await getLojaWhatsapp(loja.id);
  return <WhatsappView lojaId={loja.id} nomeLoja={loja.nome} configInicial={config} />;
}
