"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { initMercadoPago, type Payment } from "@mercadopago/sdk-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { BrickPagamento } from "@/app/l/[lojaSlug]/pagamento/BrickPagamento";

export function PagarCartao({ token, chave, total }: { token: string; chave: string; total: number }) {
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);

  useEffect(() => {
    initMercadoPago(chave, { locale: "pt-BR" });
  }, [chave]);

  const pagar: NonNullable<ComponentProps<typeof Payment>["onSubmit"]> = async ({ formData }) => {
    setErro(null);
    const r = await fetch("/api/whatsapp/pagar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        cpf: formData.payer?.identification?.number ?? "",
        cartao: { criptografado: formData.token, parcelas: formData.installments ?? 1, bandeira: formData.payment_method_id },
      }),
    });
    const d = (await r.json().catch(() => ({}))) as { status?: string; error?: string };
    if (!r.ok) {
      const mensagem = d.error ?? "Não deu pra processar agora.";
      setErro(mensagem);
      throw new Error(mensagem);
    }
    setFeito(d.status === "aprovado" ? "Pagamento aprovado! A confirmação chega no seu WhatsApp." : "Pagamento em análise. Avisamos no WhatsApp quando confirmar.");
  };

  if (feito)
    return (
      <div role="status" className="mt-6 flex flex-col items-center gap-3 rounded-mv bg-sit-pronto-suave px-4 py-6 text-center text-sm font-bold text-sit-pronto">
        <ChannelLogo origem="whatsapp" altura={32} />
        <p>{feito}</p>
      </div>
    );

  return (
    <div className="mt-5">
      <BrickPagamento
        valor={total}
        cliente={null}
        onReady={() => setErro(null)}
        onSubmit={pagar}
        onError={(e) => {
          console.error(e);
          setErro("Não foi possível carregar o pagamento. Recarregue a página.");
        }}
      />
      {erro && <p className="mt-3 text-center text-[0.85rem] font-bold text-sit-erro">{erro}</p>}
    </div>
  );
}
