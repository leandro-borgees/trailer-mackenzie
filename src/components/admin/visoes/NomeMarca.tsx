// Rótulo que cita uma marca no meio do texto ("Entrega 99Food", "iFood (repasse direto)", "Pix"): acrescenta a logo.
// Para o nome puro de um canal, use NomeCanal (mesaviva/origem-badge).
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";

export function NomeMarca({ texto }: { texto: string }) {
  const canal = /ifood/i.test(texto) ? "ifood" : /99food/i.test(texto) ? "99food" : null;
  const pagamento = texto === "Pix" ? "pix" : texto === "Mercado Pago" ? "mercadopago" : null;
  if (!canal && !pagamento) return <>{texto}</>;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
      {canal ? (
        <ChannelLogo origem={canal} altura={16} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- logo local pequena, sem otimização
        <img src={`/pagamentos/${pagamento}.svg`} alt="" className={pagamento === "pix" ? "size-4 shrink-0 object-cover object-left" : "h-4 w-auto shrink-0"} />
      )}
      <span className="min-w-0 break-words">{texto}</span>
    </span>
  );
}
