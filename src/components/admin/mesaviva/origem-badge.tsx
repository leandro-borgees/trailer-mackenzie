// Identificação do canal (iFood, 99Food, Keeta, WhatsApp, Site) em todo o sistema: logo oficial quando
// há arquivo registrado em LOGOS_ORIGEM, senão o nome. O Site usa o símbolo da própria plataforma.
import { cn } from "@/lib/cn";
import { LOGOS_ORIGEM, MARCAS_ORIGEM, nomeOrigem } from "@/lib/integracoes/origens";
import { SimboloMesaViva } from "@/components/ui/SimboloMesaViva";

/** Só a marca (logo, símbolo ou ponto da cor), pra usar ao lado de um texto que já diz o nome. */
export function ChannelLogo({ origem, altura = 20 }: { origem?: string | null; altura?: number }) {
  const o = origem ?? "proprio";
  const logo = LOGOS_ORIGEM[o];
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element -- logo local pequena, sem otimização
    return <img src={logo.arquivo} alt="" width={Math.round(altura * logo.proporcao)} height={altura} className="shrink-0 object-contain" />;
  }
  if (o === "proprio") return <span style={{ width: altura, height: altura }} className="grid shrink-0 place-items-center"><SimboloMesaViva className="size-full text-navy" /></span>;
  return <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: MARCAS_ORIGEM[o]?.fundo ?? "var(--mv-texto-2)" }} />;
}

/** Logo + texto para listas e relatórios, a partir de um texto que começa pelo nome do canal
 * ("iFood", "iFood · Loja Centro"). Texto que não é de canal passa direto. */
export function NomeCanal({ texto }: { texto: string }) {
  const nome = texto.split(" · ")[0];
  const origem = ["proprio", "ifood", "99food", "keeta", "whatsapp"].find((o) => nomeOrigem(o) === nome);
  if (!origem) return <>{texto}</>;
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <ChannelLogo origem={origem} altura={16} />
      <span className="min-w-0 break-words">{texto}</span>
    </span>
  );
}

/** Selo da origem; `altura` em px (padrão 20). */
export function OrigemBadge({
  origem,
  conta,
  altura = 20,
  className,
  limpo,
}: {
  origem?: string | null;
  /** nome da conta, só quando o canal tem 2+ contas (regra em src/lib/integracoes/nomes.ts) */
  conta?: string | null;
  altura?: number;
  className?: string;
  /** sem a caixa em volta (cartões do quadro) */
  limpo?: boolean;
}) {
  const o = origem ?? "proprio";
  const nome = nomeOrigem(o);
  return (
    <span className={cn("inline-flex min-w-0 shrink-0 items-center gap-1.5", className)} title={conta ? `${nome} · ${conta}` : undefined}>
      <span
        className={cn("inline-flex items-center gap-1.5 font-extrabold leading-none text-admin-foreground", !limpo && "rounded-md border border-admin-border bg-admin-card px-2")}
        style={{ height: altura + (limpo ? 0 : 4), fontSize: Math.max(11, altura * 0.62) }}
      >
        <ChannelLogo origem={o} altura={altura} />
        <span>{nome}</span>
      </span>
      {conta && <span className="max-w-[9rem] truncate rounded-md bg-acao-suave px-1.5 py-0.5 text-xs font-bold text-admin-foreground">{conta}</span>}
    </span>
  );
}
