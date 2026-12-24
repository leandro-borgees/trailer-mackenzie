import { notFound } from "next/navigation";
import { requireClienteComEmail, souAdminDaLoja } from "@/lib/data/perfil";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { viewportCliente } from "@/components/cliente/viewport";
import { PerfilClient } from "./PerfilClient";
import { getProgresso } from "@/lib/fidelidade/progresso";

export const viewport = viewportCliente;

export default async function Perfil({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const { perfil, email } = await requireClienteComEmail(lojaSlug);
  const [isAdminDaLoja, fidelidade] = await Promise.all([souAdminDaLoja(loja.id), getProgresso(loja.id, perfil.id)]);
  return <PerfilClient perfil={perfil} email={email} isAdminDaLoja={isAdminDaLoja} lojaId={loja.id} fidelidade={fidelidade} />;
}
