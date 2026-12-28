import Image from "next/image";
import Link from "next/link";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { CANAIS } from "@/components/ui/AuthShell";
import cozinha from "../../../public/vitrine/bastidor/cozinha.webp";

/** Metade com foto das telas de acesso do lojista (entrar e recuperar senha). */
export function PainelAcesso() {
  return (
    <div className="relative flex min-h-56 flex-col justify-between gap-6 overflow-hidden bg-grafite p-6 text-white lg:p-16">
      <Image src={cozinha} alt="" fill priority sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover" />
      <div className="absolute inset-0 bg-grafite/70" />
      <Link href="/mesaviva" className="relative self-start" aria-label="TeiFood, ir para o site">
        {/* eslint-disable-next-line @next/next/no-img-element -- logo local pequena */}
        <img src="/marca/logo-claro.webp" alt="TeiFood" className="h-9 w-auto" />
      </Link>
      <div className="relative">
        <p className="font-(family-name:--font-marca) text-3xl leading-[1.1] font-extrabold tracking-tight lg:text-[3.25rem]">
          Todo pedido chega à mesma fila.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {CANAIS.map((c) => (
            <li key={c.origem} className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-navy">
              <ChannelLogo origem={c.origem} altura={18} /> {c.nome}
            </li>
          ))}
        </ul>
      </div>
      <span className="hidden lg:block" />
    </div>
  );
}
