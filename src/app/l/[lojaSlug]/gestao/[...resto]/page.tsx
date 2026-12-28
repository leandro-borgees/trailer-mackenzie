import { notFound } from "next/navigation";

// endereço que não existe dentro do painel: cai no 404 do próprio painel
export default function Desconhecida() {
  notFound();
}
