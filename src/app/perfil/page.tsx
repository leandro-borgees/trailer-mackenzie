import { requireClienteComEmail } from "@/lib/data/perfil";
import { PerfilClient } from "./PerfilClient";

export default async function Perfil() {
  const { perfil, email } = await requireClienteComEmail();
  return <PerfilClient perfil={perfil} email={email} />;
}
