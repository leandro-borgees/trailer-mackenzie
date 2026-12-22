import type { ReactNode } from "react";
import type { Viewport } from "next";
import { requireSuperAdmin } from "@/lib/data/perfil";

export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function SuperAdminLayout({ children }: { children: ReactNode }) {
  await requireSuperAdmin();
  return children;
}
