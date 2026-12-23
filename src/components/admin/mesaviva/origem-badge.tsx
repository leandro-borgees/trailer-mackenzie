// Selo de origem do pedido (iFood, 99Food, Keeta, WhatsApp, Site). Logos desenhadas em SVG como
// aproximação da marca (cor + nome); pra usar o arquivo oficial de uma marca, troque só
// o desenho dela aqui — o resto das telas usa este componente.
import { Globe, Monitor } from "lucide-react";
import { cn } from "@/lib/cn";
import { MARCAS_ORIGEM, nomeOrigem } from "@/lib/integracoes/origens";

const LARGURA: Record<string, number> = { ifood: 46, "99food": 60, keeta: 48, whatsapp: 66 };

function LogoMarca({ origem, altura }: { origem: string; altura: number }) {
  const marca = MARCAS_ORIGEM[origem];
  const largura = LARGURA[origem] ?? 52;
  const nome = nomeOrigem(origem);
  return (
    <svg
      role="img"
      aria-label={nome}
      width={(largura / 20) * altura}
      height={altura}
      viewBox={`0 0 ${largura} 20`}
      className="shrink-0"
    >
      <rect width={largura} height="20" rx="6" fill={marca.fundo} />
      {origem === "99food" ? (
        <>
          <text x="6" y="14.5" fontSize="13" fontWeight="900" fill={marca.texto} fontFamily="system-ui, sans-serif">
            99
          </text>
          <text x="23" y="14" fontSize="10" fontWeight="800" fill={marca.texto} fontFamily="system-ui, sans-serif">
            food
          </text>
        </>
      ) : (
        <text
          x={largura / 2}
          y="14"
          textAnchor="middle"
          fontSize={origem === "ifood" ? 12.5 : 12}
          fontWeight="900"
          fontStyle={origem === "ifood" ? "italic" : "normal"}
          letterSpacing={origem === "keeta" ? "0.2" : "-0.3"}
          fill={marca.texto}
          fontFamily="system-ui, sans-serif"
        >
          {origem === "ifood" ? "ifood" : nome.toLowerCase()}
        </text>
      )}
    </svg>
  );
}

/** Selo da origem; `altura` em px (padrão 20). Site (próprio) usa o ícone neutro da loja. */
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
  /** quadro de Pedidos: iFood como logotipo sem fundo e Site sem caixa (a conta é mostrada à parte) */
  limpo?: boolean;
}) {
  const o = origem ?? "proprio";
  if (limpo && o === "ifood") {
    return (
      <span role="img" aria-label="iFood" className={cn("shrink-0 font-black italic leading-none tracking-tighter", className)} style={{ color: MARCAS_ORIGEM.ifood.fundo, fontSize: altura, fontFamily: "system-ui, sans-serif" }}>
        ifood
      </span>
    );
  }
  if (limpo && !MARCAS_ORIGEM[o]) {
    return (
      <span className={cn("inline-flex shrink-0 items-center gap-1.5 font-extrabold", className)} style={{ fontSize: altura * 0.7 }}>
        <Monitor style={{ width: altura * 0.9, height: altura * 0.9 }} aria-hidden />
        {nomeOrigem(o)}
      </span>
    );
  }
  if (MARCAS_ORIGEM[o]) {
    return (
      <span className={cn("inline-flex min-w-0 items-center gap-1", className)} title={conta ? `${nomeOrigem(o)} · ${conta}` : undefined}>
        <LogoMarca origem={o} altura={altura} />
        {conta && (
          <span
            className="max-w-[9rem] truncate rounded-md px-1.5 font-bold"
            style={{ height: altura, lineHeight: `${altura}px`, fontSize: Math.max(10, altura * 0.5), background: MARCAS_ORIGEM[o].fundo + "26", color: "inherit" }}
          >
            {conta}
          </span>
        )}
      </span>
    );
  }
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-md bg-admin-muted px-1.5 font-bold text-admin-foreground", className)}
      style={{ height: altura, fontSize: Math.max(10, altura * 0.55) }}
    >
      <Globe className="size-3" aria-hidden />
      {nomeOrigem(o)}
    </span>
  );
}
