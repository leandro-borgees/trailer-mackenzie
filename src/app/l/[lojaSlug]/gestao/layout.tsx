import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { AdminRealtimeAlerta } from "@/components/admin/AdminRealtimeAlerta";

export default async function GestaoLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lojaSlug: string }>;
}) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await requireAdminDaLoja(loja.slug, loja.id);

  return (
    <>
      <AdminRealtimeAlerta lojaId={loja.id} />
      {children}
    </>
  );
}
