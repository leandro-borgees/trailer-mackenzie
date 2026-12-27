import { notFound } from "next/navigation";
import { requireClienteComEmail, souAdminDaLoja } from "@/lib/data/perfil";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { viewportCliente } from "@/components/cliente/viewport";
import { PerfilClient } from "./PerfilClient";
import { getProgresso } from "@/lib/fidelidade/progresso";
import { getSaldoCashback } from "@/lib/fidelidade/cashback";

export const viewport = viewportCliente;

export default async function Perfil({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const { perfil, email, convidado } = await requireClienteComEmail(lojaSlug);
  const [isAdminDaLoja, fidelidade, cashback] = await Promise.all([souAdminDaLoja(loja.id), getProgresso(loja.id, perfil.id), getSaldoCashback(loja.id)]);
  return <PerfilClient perfil={perfil} email={email} convidado={convidado} isAdminDaLoja={isAdminDaLoja} lojaId={loja.id} fidelidade={fidelidade} cashback={cashback} />;
}
