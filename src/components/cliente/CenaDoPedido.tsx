import { Bike, Clock, CookingPot, PartyPopper, ShoppingBag } from "lucide-react";
import type { Cena } from "@/lib/app/cena";

const icones = { espera: Clock, cozinha: CookingPot, pronto: ShoppingBag, rua: Bike, fim: PartyPopper };

/** Desenho animado do momento do pedido. Enfeite: quem informa é a frase ao lado. */
export function CenaDoPedido({ cena }: { cena: Cena }) {
  const Icone = icones[cena];
  return (
    <div key={cena} aria-hidden className={`mv-cena mv-cena-${cena}`}>
      {cena === "cozinha" && (
        <span className="mv-vapor">
          <i />
          <i />
          <i />
        </span>
      )}
      <span className="mv-cena-icone">
        <Icone className="size-9" strokeWidth={1.8} />
      </span>
      {cena === "rua" && <span className="mv-estrada" />}
    </div>
  );
}
