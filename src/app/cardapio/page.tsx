import { getProdutos } from "@/lib/data/produtos";
import { requireCliente } from "@/lib/data/perfil";
import { CardapioClient } from "./CardapioClient";

export default async function Cardapio() {
  const [produtos, perfil] = await Promise.all([getProdutos(), requireCliente()]);

  return <CardapioClient produtos={produtos} nome={perfil.nome} />;
}
