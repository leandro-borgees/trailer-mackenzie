"use client";

// Escolha de canal/origem com a marca ao lado do nome (um <select> nativo não aceita logo).
import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { cn } from "@/lib/cn";
import { ChannelLogo } from "./origem-badge";

export interface OpcaoCanal {
  valor: string;
  rotulo: string;
  /** id do canal, quando a opção é um canal de venda */
  origem?: string;
}

const Marca = ({ origem }: { origem?: string }) => (origem ? <ChannelLogo origem={origem} altura={16} /> : null);

export function SeletorCanal({
  rotulo,
  opcoes,
  value,
  defaultValue = "",
  onChange,
  name,
  className,
}: {
  /** nome acessível do campo */
  rotulo: string;
  opcoes: OpcaoCanal[];
  value?: string;
  defaultValue?: string;
  onChange?: (valor: string) => void;
  /** em formulário sem JavaScript de estado: envia o valor com este nome */
  name?: string;
  className?: string;
}) {
  const [interno, setInterno] = useState(defaultValue);
  const atual = value ?? interno;
  const escolhida = opcoes.find((o) => o.valor === atual) ?? opcoes[0];
  return (
    <>
      {name && <input type="hidden" name={name} value={atual} />}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`${rotulo}: ${escolhida?.rotulo ?? ""}`}
            className={cn("flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-admin-input bg-admin-card px-3 text-left text-sm font-semibold text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring", className)}
          >
            <Marca origem={escolhida?.origem} />
            <span className="min-w-0 flex-1 truncate">{escolhida?.rotulo}</span>
            <ChevronDown className="size-4 shrink-0" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="admin-theme max-h-72 min-w-48 overflow-y-auto">
          {opcoes.map((o) => (
            <DropdownMenuItem
              key={o.valor}
              className="min-h-10 gap-2"
              aria-current={o.valor === atual ? "true" : undefined}
              onSelect={() => {
                setInterno(o.valor);
                onChange?.(o.valor);
              }}
            >
              <Marca origem={o.origem} />
              <span className="flex-1">{o.rotulo}</span>
              {o.valor === atual && <Check className="size-4" aria-hidden />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
