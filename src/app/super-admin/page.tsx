import { listarLojas } from "@/lib/data/lojas";
import { SuperAdminView } from "./SuperAdminView";

export default async function SuperAdmin() {
  const lojas = await listarLojas();
  return <SuperAdminView lojasIniciais={lojas} />;
}
