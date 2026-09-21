import type { ReactNode } from "react";
import { requireSuperAdmin } from "@/lib/data/perfil";

export default async function SuperAdminLayout({ children }: { children: ReactNode }) {
  await requireSuperAdmin();
  return children;
}
