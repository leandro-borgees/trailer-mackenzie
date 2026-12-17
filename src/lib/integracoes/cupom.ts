import { formatMoney } from "@/lib/format";
import type { OrigemDados } from "@/lib/types";

type Cupom = NonNullable<OrigemDados["cupom"]>;

/** "Cupom/desconto: R$ 10,00 (iFood paga R$ 6,00 · loja paga R$ 4,00)": o iFood exige mostrar
 * o valor e quem arca com o custo. */
export function textoCupom(c: Cupom): string {
  const partes = [
    c.ifood > 0 ? `iFood paga ${formatMoney(c.ifood)}` : null,
    (c.plataforma ?? 0) > 0 ? `99Food paga ${formatMoney(c.plataforma ?? 0)}` : null,
    c.loja > 0 ? `loja paga ${formatMoney(c.loja)}` : null,
    c.outros > 0 ? `outros ${formatMoney(c.outros)}` : null,
  ].filter((p): p is string => !!p);
  return `Cupom/desconto: ${formatMoney(c.valor)}${partes.length ? ` (${partes.join(" · ")})` : ""}`;
}
