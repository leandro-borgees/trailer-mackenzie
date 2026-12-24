import { notFound } from "next/navigation";

// endereço que não existe dentro da loja: cai no 404 da própria loja
export default function Desconhecida() {
  notFound();
}
