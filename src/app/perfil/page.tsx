import { requireCliente, getEmailAtual } from "@/lib/data/perfil";
import { PerfilClient } from "./PerfilClient";

export default async function Perfil() {
  const [perfil, email] = await Promise.all([requireCliente(), getEmailAtual()]);
  return <PerfilClient perfil={perfil} email={email} />;
}
