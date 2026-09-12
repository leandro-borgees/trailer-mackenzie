import type { ReactNode } from "react";
import { AdminRealtimeAlerta } from "@/components/admin/AdminRealtimeAlerta";

export default function GestaoLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AdminRealtimeAlerta />
      {children}
    </>
  );
}
