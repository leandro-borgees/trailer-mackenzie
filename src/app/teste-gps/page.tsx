// Página de teste DESCARTÁVEL: a localização continua chegando com o Maps em janelinha?
// Apagar depois do teste. Nada é gravado no banco nem enviado.
import type { Metadata } from "next";
import { TesteGps } from "./TesteGps";

export const metadata: Metadata = { title: "Teste de localização", robots: { index: false, follow: false } };

export default function Pagina() {
  return <TesteGps />;
}
