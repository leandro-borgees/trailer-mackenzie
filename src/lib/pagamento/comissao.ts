// Taxa fixa da plataforma por venda online (split 1:1 do Mercado Pago). Só servidor.
// Desligada sem a env MERCADOPAGO_COMISSAO_CENTAVOS; nesse caso a cobrança é a de sempre (Orders).
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export function comissaoConfiguradaCentavos(valor = process.env.MERCADOPAGO_COMISSAO_CENTAVOS): number {
  const n = Number(valor?.trim() || 0);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** A conta conectada pode pagar comissão? Precisa ser OAuth e não ser a do dono do app. */
export function contaPagaComissao(conta: { userId: string } | null, donoUserId = process.env.MERCADOPAGO_DONO_USER_ID): boolean {
  return !!conta && conta.userId !== donoUserId?.trim();
}

/** Sem a migration não há onde gravar a comissão: não cobra o que o painel não saberia mostrar. */
async function bancoGuardaComissao(): Promise<boolean> {
  const { error } = await createServiceRoleClient().from("gateway_taxas").select("comissao").limit(1);
  if (error) console.error("comissão desligada: falta a migration no banco?", error.message);
  return !error;
}

/** Comissão (centavos) que vale para esta loja; 0 = não cobrar. */
export async function comissaoDaLoja(conta: { userId: string } | null): Promise<number> {
  const centavos = comissaoConfiguradaCentavos();
  if (!centavos || !contaPagaComissao(conta)) return 0;
  return (await bancoGuardaComissao()) ? centavos : 0;
}
