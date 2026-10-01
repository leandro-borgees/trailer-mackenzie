// Selo de origem do pedido (iFood, 99Food, Keeta, Site). Logos desenhadas em SVG como
// aproximação da marca (cor + nome); pra usar o arquivo oficial de uma marca, troque só
// o desenho dela aqui — o resto das telas usa este componente.
import { Globe } from "lucide-react";
import { cn } from "@/lib/cn";
import { MARCAS_ORIGEM, nomeOrigem } from "@/lib/integracoes/origens";

const LARGURA: Record<string, number> = { ifood: 46, "99food": 60, keeta: 48 };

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
export function OrigemBadge({ origem, altura = 20, className }: { origem?: string | null; altura?: number; className?: string }) {
  const o = origem ?? "proprio";
  if (MARCAS_ORIGEM[o]) {
    return (
      <span className={cn("inline-flex", className)}>
        <LogoMarca origem={o} altura={altura} />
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
