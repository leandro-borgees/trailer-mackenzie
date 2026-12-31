"use client";

// Casca da Gestão (identidade azul-marinho, redesenho v2). Uso: docs/redesign/base-v2.md.
//  - lateral com 8 áreas (computador), barra inferior + "Mais" (celular)
//  - topo navy de 72px: marca, loja, chave aberta/fechada, "Ao vivo" (só com o
//    tempo real conectado), busca, assistente e conta; abaixo, as abas da área
//  - busca/atalhos Ctrl+K e G + tecla
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MenuBarra } from "@/components/app/MenuBarra";
import { tipoDaTroca } from "@/lib/app/troca";
import { vibrar } from "@/lib/app/vibrar";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Command as CommandIcon,
  CornerDownLeft,
  LayoutGrid,
  LogOut,
  Power,
  Radio,
  Search,
  ShoppingBag,
  MessageSquare,
  Store,
  Users,
  UtensilsCrossed,
  Settings,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/shadcn/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/shadcn/dropdown-menu";
import { Switch } from "@/components/ui/shadcn/switch";
import { cn } from "@/lib/cn";
import { LogoTeiFood, SimboloTeiFood } from "@/components/ui/MarcaTeiFood";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { sireneLigada, alternarSirene } from "@/lib/pedidos/sirene";
import { Sexta } from "@/components/admin/assistente/Sexta";
import { AvisoPagamento } from "@/components/admin/AvisoPagamento";
import { marcarRolagem } from "@/lib/rolagem";
import { removerAparelhoDoPainel } from "@/lib/push/push-painel";
import { useAchados } from "@/lib/busca-painel";
import { EVENTO_ABRIR_ASSISTENTE, useGestao } from "./gestao-context";
import { abaAtiva, gruposNav, localizarRota, type AdminAba, type AdminNavGroup, type AdminNavItem } from "./nav";
import { PILULA, PILULAS, PILULA_ATIVA, PILULA_INATIVA, useMostrarAbaAtiva } from "./shared";

export type { AdminNavItem } from "./nav";

function useSair() {
  const router = useRouter();
  return useCallback(async () => {
    if (isSupabaseConfigured) {
      const { createClient } = await import("@/lib/supabase/client");
      await removerAparelhoDoPainel();
      await createClient().auth.signOut();
    }
    router.push("/entrar");
  }, [router]);
}

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function statusLoja(aberto: boolean | undefined, foraDoHorario: boolean | undefined) {
  if (aberto === undefined) return null;
  // texto sempre junto da cor
  if (foraDoHorario) return { texto: "Fora do horário", fundo: "bg-sit-pendente-suave text-sit-pendente" };
  return aberto ? { texto: "Loja aberta", fundo: "bg-sit-pronto-suave text-sit-pronto" } : { texto: "Loja fechada", fundo: "bg-sit-erro-suave text-sit-erro" };
}

/** A chave da loja: fica no topo de todas as telas. */
function ChaveLoja({ aberto, foraDoHorario, onToggle }: { aberto?: boolean; foraDoHorario?: boolean; onToggle?: () => void }) {
  const st = statusLoja(aberto, foraDoHorario);
  if (!st) return null;
  return (
    <label className={cn("flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg pl-3 pr-2", st.fundo)}>
      <span className="size-2 rounded-full bg-current" data-fechada={!aberto || !!foraDoHorario} aria-hidden />
      <span className="whitespace-nowrap text-xs font-bold sm:text-sm">{st.texto}</span>
      <Switch
        aria-label="Alterar status da loja"
        checked={!!aberto}
        onCheckedChange={() => onToggle?.()}
        className="data-[state=checked]:bg-sit-pronto data-[state=unchecked]:bg-navy/40"
      />
    </label>
  );
}

/** Quantos pedidos esperam (novos e em preparo), ao lado do item "Pedidos". */
function ContadorFila({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cn("min-w-5 rounded-full bg-mostarda px-1.5 text-center text-xs leading-5 font-extrabold text-titulo tabular-nums", className)}>
      {n > 99 ? "99+" : n}
      <span className="sr-only"> na fila</span>
    </span>
  );
}

function Menu({ grupos, atual, compacto }: { grupos: AdminNavGroup[]; atual?: string; compacto?: boolean }) {
  const gestao = useGestao();
  const fechados = gestao?.gruposFechados ?? [];
  const lista = useRef<HTMLElement>(null);
  // a tela atual nunca fica escondida abaixo da dobra (menu maior que a janela)
  useEffect(() => {
    lista.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [atual]);
  return (
    <nav ref={lista} className="flex-1 scroll-py-3 overflow-y-auto border-b border-admin-border px-3 pb-2 [scrollbar-width:thin]" aria-label="Navegação principal">
      {grupos.map((g) => {
        // o grupo da tela atual nunca fica escondido
        const aberto = compacto || !fechados.includes(g.label) || g.items.some((i) => i.href === atual);
        return (
          <div key={g.label} className="mb-1">
            {!compacto && g.items.length > 1 && (
              <button type="button" aria-expanded={aberto} onClick={() => gestao?.alternarGrupo(g.label)} className="flex min-h-8 w-full items-center justify-between rounded-md px-3 text-xs font-bold uppercase tracking-wider text-admin-sidebar-muted hover:bg-admin-muted">
                {g.label}
                <ChevronDown className={cn("size-3.5 transition-transform", !aberto && "-rotate-90")} />
              </button>
            )}
            {aberto &&
              g.items.map((item) => {
                const ativo = item.href === atual;
                const Icon = item.icon;
                const fila = item.label === "Pedidos" ? (gestao?.naFila ?? 0) : 0;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    target={item.externo ? "_blank" : undefined}
                    rel={item.externo ? "noopener noreferrer" : undefined}
                    title={compacto ? item.label : undefined}
                    aria-label={compacto ? (fila ? `${item.label}, ${fila} na fila` : item.label) : undefined}
                    aria-current={ativo ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-9 w-full items-center gap-3 rounded-lg px-3 text-[0.95rem] font-semibold transition-colors",
                      compacto && "justify-center px-0",
                      ativo
                        ? "bg-destaque-suave font-bold text-navy before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-destaque"
                        : "text-admin-sidebar-foreground hover:bg-acao-suave",
                    )}
                  >
                    <Icon className="size-5 shrink-0" strokeWidth={1.8} />
                    {!compacto && <span className="truncate">{item.label}</span>}
                    <ContadorFila n={fila} className={compacto ? "absolute top-0.5 right-1" : "ml-auto"} />
                  </Link>
                );
              })}
          </div>
        );
      })}
    </nav>
  );
}

/** Som de pedido novo neste aparelho — igual ao interruptor "Sirene Ligada" do BigDim. */
function SireneSwitch({ lojaId, compacto }: { lojaId: string | null; compacto?: boolean }) {
  const [ligada, setLigada] = useState(() => (lojaId ? sireneLigada(lojaId) : true));
  if (!lojaId) return null;
  return (
    <label
      className={cn(
        "flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-bold text-admin-sidebar-muted",
        compacto && "justify-center px-0",
      )}
      title={ligada ? "Sirene ligada: toca som quando chega pedido" : "Sirene desligada: sem som de pedido novo"}
    >
      {!compacto && <span className="flex-1 truncate">Sirene {ligada ? "ligada" : "desligada"}</span>}
      <Switch
        aria-label="Som de pedido novo"
        checked={ligada}
        onCheckedChange={(v) => {
          setLigada(v);
          alternarSirene(lojaId, v);
        }}
        className="data-[state=checked]:bg-sit-pronto data-[state=unchecked]:bg-navy/40"
      />
    </label>
  );
}

/** Abas da área atual: fileira rolável de pílulas. */
function AbasArea({ abas, pathname }: { abas: AdminAba[]; pathname: string }) {
  const fileira = useMostrarAbaAtiva<HTMLElement>(pathname);
  const router = useRouter();
  const secao = useSearchParams().get("secao");
  useEffect(() => marcarRolagem(fileira.current), [fileira]);
  return (
    <div className="px-4 pt-4 md:px-6 xl:px-8">
    <nav ref={fileira} aria-label="Seções desta área" className={cn("mv-rolagem-x", PILULAS)}>
      {abas.filter((a) => !a.oculta).map((aba) => {
        const [caminho, busca] = aba.href.split("?secao=");
        // seções de uma mesma tela se distinguem pelo ?secao=
        const ativo = busca ? pathname === caminho && secao === busca : abaAtiva(aba, pathname) && !(secao && pathname === aba.href);
        const classe = cn(PILULA, ativo ? PILULA_ATIVA : PILULA_INATIVA);
        return aba.emBreve ? (
          <span key={aba.href} className={cn(classe, "opacity-50")} aria-disabled="true">
            {aba.label} (em breve)
          </span>
        ) : (
          <Link
            key={aba.href}
            href={aba.href}
            aria-current={ativo ? "page" : undefined}
            className={classe}
            // nos relatórios, o período escolhido segue junto
            onClick={(e) => {
              const dias = new URLSearchParams(window.location.search).get("dias");
              if (!dias || !aba.href.includes("/relatorios") || e.metaKey || e.ctrlKey) return;
              e.preventDefault();
              router.push(`${aba.href}?dias=${dias}`);
            }}
          >
            {aba.label}
          </Link>
        );
      })}
    </nav>
    </div>
  );
}

const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");

function MenuUsuario({ nomeAdmin, nomeLoja, lojaSlug }: { nomeAdmin: string; nomeLoja: string; lojaSlug: string }) {
  const sair = useSair();
  const souOperador = useGestao()?.papel === "operador";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Minha conta" className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg text-navy hover:bg-admin-muted min-[1360px]:px-2">
          <span className="grid size-9 place-items-center rounded-full bg-creme text-xs font-extrabold" aria-hidden>{iniciais(nomeAdmin)}</span>
          <span className="hidden max-w-[10rem] truncate text-sm font-bold min-[1360px]:block">{nomeAdmin}</span>
          <ChevronDown className="hidden size-4 min-[1360px]:block" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" className="w-56">
        <DropdownMenuLabel>
          <span className="block truncate text-sm text-admin-foreground">{nomeAdmin}</span>
          <span className="block truncate font-normal">{nomeLoja}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {!souOperador && (
          <DropdownMenuItem asChild>
            <Link href={`/l/${lojaSlug}/gestao/loja`}><Settings /> Ajustes da loja</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href={`/l/${lojaSlug}/gestao/impressao`}><Printer /> Impressão</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/l/${lojaSlug}/cardapio`}><Store /> Ver cardápio</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={sair} className="text-admin-destructive">
          <LogOut /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface AcaoBusca {
  id: string;
  rotulo: string;
  grupo: string;
  icon: AdminNavItem["icon"];
  atalho?: string;
  executar: () => void;
}

function Busca({
  aberta,
  onOpenChange,
  acoes,
  lojaSlug,
}: {
  lojaSlug: string;
  aberta: boolean;
  onOpenChange: (v: boolean) => void;
  acoes: AcaoBusca[];
}) {
  const [consulta, setConsulta] = useState("");
  const [indice, setIndice] = useState(0);
  // pedido, cliente e produto vêm do banco (o filtro de texto abaixo é só das telas e ações)
  const achados = useAchados(lojaSlug, aberta ? consulta : "");
  const router = useRouter();
  const filtradas = useMemo(() => {
    const q = normalizar(consulta.trim());
    if (!q) return acoes;
    const icones = { Pedidos: ShoppingBag, Clientes: Users, Produtos: UtensilsCrossed };
    return [
      ...acoes.filter((a) => normalizar(`${a.rotulo} ${a.grupo}`).includes(q)),
      ...achados.map((r): AcaoBusca => ({ id: r.id, rotulo: r.rotulo, grupo: r.grupo, icon: icones[r.grupo], executar: () => router.push(r.href) })),
    ];
  }, [acoes, consulta, achados, router]);

  function mudar(v: boolean) {
    if (!v) {
      setConsulta("");
      setIndice(0);
    }
    onOpenChange(v);
  }
  function rodar(a: AcaoBusca | undefined) {
    if (!a) return;
    mudar(false);
    a.executar();
  }

  const grupos = Array.from(new Set(filtradas.map((a) => a.grupo)));
  return (
    <Dialog open={aberta} onOpenChange={mudar}>
      <DialogContent className="mv-do-topo top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0 max-sm:bottom-auto max-sm:top-0 max-sm:rounded-b-2xl max-sm:rounded-t-none max-sm:p-0">
        <DialogTitle className="sr-only">Buscar ou executar</DialogTitle>
        <div className="flex items-center gap-3 border-b border-admin-border pl-4 pr-14">
          <Search className="size-4 shrink-0 text-admin-muted-foreground" />
          <input
            autoFocus
            value={consulta}
            onChange={(e) => {
              setConsulta(e.target.value);
              setIndice(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndice((i) => Math.min(i + 1, filtradas.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndice((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                rodar(filtradas[indice]);
              }
            }}
            placeholder="Buscar pedido, cliente, produto ou tela…"
            aria-label="Buscar"
            className="h-14 flex-1 bg-transparent text-sm outline-none placeholder:text-admin-muted-foreground"
          />
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-2">
          {filtradas.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-admin-muted-foreground">Nada encontrado. Tente “pedidos” ou “cardápio”.</p>
          )}
          {grupos.map((g) => (
            <div key={g} className="mb-1">
              <p className="px-3 pb-1 pt-2 text-xs font-semibold text-admin-muted-foreground">{g}</p>
              {filtradas
                .filter((a) => a.grupo === g)
                .map((a) => {
                  const i = filtradas.indexOf(a);
                  const Icon = a.icon;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onMouseEnter={() => setIndice(i)}
                      onClick={() => rodar(a)}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold",
                        i === indice ? "bg-admin-muted text-admin-foreground" : "text-admin-foreground",
                      )}
                    >
                      <Icon className="size-4 shrink-0" />
                      <span className="flex-1">{a.rotulo}</span>
                      {a.atalho && (
                        <kbd className="rounded border border-admin-border bg-admin-muted px-1.5 text-xs font-bold text-admin-muted-foreground">
                          G {a.atalho.toUpperCase()}
                        </kbd>
                      )}
                      {i === indice && <CornerDownLeft className="size-3.5" />}
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AppShell({
  lojaSlug,
  nomeLoja,
  nomeAdmin = "Admin",
  aberto: abertoProp,
  foraDoHorario: foraProp,
  onToggleAberto: onToggleProp,
  children,
}: {
  lojaSlug: string;
  nomeLoja: string;
  nomeAdmin?: string;
  aberto?: boolean;
  foraDoHorario?: boolean;
  onToggleAberto?: () => void;
  children: React.ReactNode;
}) {
  const [mais, setMais] = useState(false);
  const [filtroMais, setFiltroMais] = useState("");
  const [busca, setBusca] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sair = useSair();
  const gestao = useGestao();
  const recolhido = gestao?.menuRecolhido ?? false;
  const animar = gestao?.menuAnimado ?? false;
  const aberto = abertoProp ?? gestao?.aberto;
  const foraDoHorario = foraProp ?? gestao?.foraDoHorario;
  const onToggleAberto = onToggleProp ?? gestao?.alternarAberto;
  const grupos = useMemo(() => gruposNav(lojaSlug, gestao?.papel), [lojaSlug, gestao?.papel]);
  const todos = useMemo(() => grupos.flatMap((g) => g.items), [grupos]);
  const rota = localizarRota(grupos, pathname);
  const abas = rota?.item.abas;

  // a folha "Mais" só existe no celular: se a janela crescer (tablet girado), fecha, senão fica um modal invisível travando a tela
  useEffect(() => {
    const largo = window.matchMedia("(min-width: 768px)");
    const aoMudar = () => largo.matches && setMais(false);
    largo.addEventListener("change", aoMudar);
    return () => largo.removeEventListener("change", aoMudar);
  }, []);

  // Ctrl/Cmd+K abre a busca; "G" e depois I/P/C/R navega
  useEffect(() => {
    let pendente = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const porAtalho = new Map(todos.filter((i) => i.atalho).map((i) => [i.atalho!, i.href]));
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBusca((v) => !v);
        return;
      }
      const alvo = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) || alvo.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tecla = e.key.toLowerCase();
      const destino = porAtalho.get(tecla);
      if (pendente && destino) {
        router.push(destino);
        pendente = false;
        return;
      }
      pendente = tecla === "g";
      clearTimeout(timer);
      if (pendente) timer = setTimeout(() => (pendente = false), 1200);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(timer);
    };
  }, [todos, router]);

  const acoes: AcaoBusca[] = useMemo(() => {
    // destinos primeiro: o Enter da busca vazia leva a uma tela, nunca fecha a loja nem sai da conta
    const lista: AcaoBusca[] = [];
    for (const g of grupos) {
      for (const item of g.items) {
        for (const destino of item.abas ?? [{ href: item.href, titulo: item.label, emBreve: false }]) {
          if (destino.emBreve) continue;
          lista.push({
            id: destino.href,
            rotulo: destino.titulo,
            grupo: "Ir para",
            icon: item.icon,
            atalho: destino.href === item.href ? item.atalho : undefined,
            executar: () => router.push(destino.href),
          });
        }
      }
    }
    // fechar a loja fica fora da busca; abrir é seguro
    if (aberto === false && onToggleAberto) {
      lista.push({ id: "acao-loja", rotulo: "Abrir a loja agora", grupo: "Ações rápidas", icon: Power, executar: onToggleAberto });
    }
    lista.push({ id: "acao-sair", rotulo: "Sair da conta", grupo: "Ações rápidas", icon: LogOut, executar: sair });
    return lista;
  }, [grupos, aberto, onToggleAberto, sair, router]);

  // Início, Pedidos, Cardápio, Marketing: a aba de Marketing fica acesa em qualquer tela do grupo.
  // Papel sem um desses itens (ex.: operador, menu bem mais curto): usa os 4 primeiros do menu dele.
  const barraPadrao = [["Início", "Início"], ["Pedidos", "Pedidos"], ["Cardápio", "Cardápio"], ["Campanhas", "Marketing"]]
    .map(([label, rotulo]) => {
      const item = todos.find((i) => i.label === label);
      return item ? { ...item, rotulo } : null;
    });
  const barra = barraPadrao.every((x) => x !== null)
    ? (barraPadrao as NonNullable<(typeof barraPadrao)[number]>[])
    : todos.slice(0, 4).map((i) => ({ ...i, rotulo: i.label }));
  const ativaNaBarra = rota?.grupo.label === "Marketing" ? 3 : barra.findIndex((a) => a.href === rota?.item.href);
  const naBarra = ativaNaBarra >= 0;

  // "Mais": as áreas agrupadas; digitando, acha também as telas de dentro de cada área
  const termo = normalizar(filtroMais.trim());
  const gruposMais = grupos
    .map((g) => ({
      label: g.label,
      destinos: g.items.flatMap((item) =>
        (termo ? (item.abas?.filter((a) => !a.emBreve) ?? [{ href: item.href, titulo: item.label, exact: item.exact }]) : [{ href: item.href, titulo: item.label, exact: item.exact }])
          .filter((d) => !termo || normalizar(`${d.titulo} ${item.label} ${g.label}`).includes(termo))
          .map((d) => ({ ...d, icon: item.icon, externo: item.externo, ativo: termo ? abaAtiva(d, pathname) : item.href === rota?.item.href })),
      ),
    }))
    .filter((g) => g.destinos.length > 0);

  // Modo embutido (?embutido=1): só o conteúdo da tela, sem cabeçalho/menu lateral/barra inferior —
  // usado pelo popup de "Ajustes rápidos" da fila de Pedidos, que mostra a mesma tela de Gestão dentro
  // de um iframe e não pode duplicar o menu do sistema por cima.
  if (searchParams.get("embutido") === "1") {
    return (
      <div className="admin-theme mv-painel min-h-screen bg-admin-background text-admin-foreground">
        <main className="mv-blocos min-w-0 p-4 md:p-6">{children}</main>
      </div>
    );
  }

  return (
    <div className="admin-theme mv-painel min-h-screen bg-admin-background text-admin-foreground">
      <header
        className={cn(
          "mv-topo-loja mv-navy bg-mv-topo relative z-30 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-navy md:sticky md:top-0 md:h-[72px] md:flex-nowrap md:gap-x-4 md:px-6 md:py-0",
          recolhido ? "md:ml-[68px]" : "md:ml-[248px]",
          animar && "transition-[margin] duration-(--mv-dur-menu) ease-(--mv-ease-entra)",
        )}
      >
        <Link href={todos[0].href} className="flex min-h-11 shrink-0 items-center gap-2.5 text-navy no-underline md:hidden" aria-label="TeiFood, ir para o Início">
          <SimboloTeiFood className="size-8 min-[420px]:hidden" />
          <LogoTeiFood className="h-7 max-[419px]:hidden md:h-8" />
        </Link>
        {/* no celular: segunda linha */}
        <div className="order-3 flex w-full min-w-0 items-center gap-2 md:order-none md:w-auto md:gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-2 font-bold md:h-11 md:flex-initial md:rounded-lg md:border md:border-admin-border md:px-3">
            <Store className="hidden size-5 shrink-0 md:block" aria-hidden />
            <span className="truncate md:max-w-[9rem] lg:max-w-[18rem]">{nomeLoja}</span>
          </span>
          {gestao?.aoVivo && (
            <span role="status" className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-acao-suave px-2 text-xs font-bold text-navy" title="Atualização em tempo real conectada">
              <Radio className="size-4 text-sit-pronto" aria-hidden />
              <span className="max-sm:sr-only md:max-lg:sr-only">Ao vivo</span>
            </span>
          )}
          <ChaveLoja aberto={aberto} foraDoHorario={foraDoHorario} onToggle={onToggleAberto} />
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-2">
          <span suppressHydrationWarning className="hidden whitespace-nowrap rounded-lg border border-admin-border px-3 py-2.5 text-sm font-semibold first-letter:uppercase min-[1360px]:block">
            {new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).format(new Date())}
          </span>
          <button
            type="button"
            onClick={() => setBusca(true)}
            className="hidden h-10 w-44 items-center gap-2 rounded-lg bg-admin-muted px-3 text-sm text-admin-muted-foreground hover:bg-acao-suave min-[1440px]:flex"
          >
            <Search className="size-4" />
            <span className="min-w-0 flex-1 truncate text-left">Buscar ou executar…</span>
            <kbd className="flex items-center gap-0.5 rounded border border-admin-border px-1.5 text-xs font-bold">
              <CommandIcon className="size-3" />K
            </kbd>
          </button>
          <button type="button" className="grid size-11 place-items-center rounded-lg hover:bg-admin-muted min-[1440px]:hidden" aria-label="Buscar" onClick={() => setBusca(true)}>
            <Search className="size-5" />
          </button>
          {gestao?.temAssistente && (
            <button
              type="button"
              className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-2.5 text-sm font-bold hover:bg-admin-muted lg:border lg:border-admin-border"
              aria-label="Assistente"
              onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_ASSISTENTE))}
            >
              <MessageSquare className="size-5" />
              <span className="hidden lg:inline">Assistente</span>
            </button>
          )}
          {gestao && <Sexta lojaSlug={lojaSlug} />}
          <MenuUsuario lojaSlug={lojaSlug} nomeAdmin={nomeAdmin} nomeLoja={nomeLoja} />
        </div>
      </header>

      <aside
        className={cn(
          "mv-navy bg-mv-lateral fixed inset-y-0 left-0 z-30 hidden flex-col text-admin-sidebar-foreground md:flex",
          recolhido ? "w-[68px]" : "w-[248px]",
          animar && "overflow-hidden transition-[width] duration-(--mv-dur-menu) ease-(--mv-ease-entra)",
        )}
      >
        <Link href={todos[0].href} className={cn("flex h-[72px] shrink-0 items-center gap-2.5 text-navy no-underline", recolhido ? "justify-center" : "px-5")} aria-label="TeiFood, ir para o Início">
          {recolhido ? <SimboloTeiFood className="size-8" /> : <LogoTeiFood className="h-8" />}
        </Link>
        <Menu grupos={grupos} atual={rota?.item.href} compacto={recolhido} />
        <div className="px-3 pt-1">
          <SireneSwitch lojaId={gestao?.lojaId ?? null} compacto={recolhido} />
        </div>
        <div className={cn("flex items-center gap-2 px-3 pt-2 pb-3", recolhido ? "justify-center" : "justify-between")}>
          {!recolhido && <span className="min-w-0 truncate pl-2 text-xs text-admin-sidebar-muted">{nomeLoja}</span>}
          <button
            type="button"
            onClick={gestao?.alternarMenu}
            aria-label={recolhido ? "Expandir menu" : "Recolher menu"}
            title={recolhido ? "Expandir menu" : "Recolher menu"}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-admin-sidebar-muted hover:bg-admin-muted"
          >
            {recolhido ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>
        </div>
      </aside>

      <div className={cn(recolhido ? "md:pl-[68px]" : "md:pl-[248px]", animar && "transition-[padding] duration-(--mv-dur-menu) ease-(--mv-ease-entra)")}>
        {aberto === false && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-sit-erro-suave px-3 py-2 text-sm text-sit-erro sm:px-6">
            <p>
              <b>Loja fechada.</b> O cardápio mostra “fechado agora” e não aceita pedidos.
            </p>
            {onToggleAberto && (
              <Button size="sm" onClick={onToggleAberto}>Abrir agora</Button>
            )}
          </div>
        )}
        {gestao && !gestao.recebePagamento && <AvisoPagamento lojaSlug={lojaSlug} />}
        <div
          className={cn(
            // teto de largura em tudo que é leitura, lista ou formulário; só fila, produção e mapa usam a tela toda
            /\/gestao\/(pedidos\/?$|producao|entregas)(\/|$)?/.test(pathname) ? "mx-auto max-w-[1560px]" : "mx-auto max-w-[1180px]",
          )}
        >
          {abas && <AbasArea abas={abas} pathname={pathname} />}
          {/* o espaço no fim deixa o botão de chat do iFood fora das últimas linhas */}
          <main className={"mv-blocos min-w-0 p-4 pb-40 md:p-6 md:pb-24 xl:p-8 xl:pb-24"}>{children}</main>
        </div>
      </div>

      <nav
        aria-label="Navegação rápida"
        className="mv-menu-inferior mv-menu-rotulos pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="pointer-events-auto relative mx-auto grid max-w-[520px] grid-cols-5">
        <MenuBarra menu="painel" total={5} ativa={naBarra ? ativaNaBarra : 4} />
        {barra.map((item, i) => {
          const ativo = i === ativaNaBarra;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={ativo ? "page" : undefined}
              onClick={() => !ativo && vibrar(8)}
              transitionTypes={tipoDaTroca(ativaNaBarra, i)}
              data-ativo={ativo || undefined}
              className="mv-menu-item relative flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-bold no-underline"
            >
              <Icon className="size-6" strokeWidth={ativo ? 2.3 : 1.8} />
              {item.rotulo}
              {item.label === "Pedidos" && <ContadorFila n={gestao?.naFila ?? 0} className="absolute top-2 left-[calc(50%+8px)]" />}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMais(true)}
          data-ativo={!naBarra || undefined}
          className="mv-menu-item relative flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-bold"
        >
          <LayoutGrid className="size-6" strokeWidth={!naBarra ? 2.3 : 1.8} />
          Mais
        </button>
        </div>
      </nav>

      <Dialog open={mais} onOpenChange={(v) => { setMais(v); if (!v) setFiltroMais(""); }}>
        <DialogContent className="max-h-[88dvh] gap-4 overflow-y-auto p-4 md:hidden">
          <DialogTitle>Menu</DialogTitle>
          <input
            type="search"
            value={filtroMais}
            onChange={(e) => setFiltroMais(e.target.value)}
            placeholder="Buscar no menu: cupom, impressora, frete…"
            aria-label="Buscar no menu"
            className="h-12 shrink-0 rounded-full border border-admin-border bg-admin-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-admin-ring"
          />
          <div className="rounded-2xl border border-admin-border px-1">
            <SireneSwitch lojaId={gestao?.lojaId ?? null} />
          </div>
          {gruposMais.length === 0 && <p className="py-4 text-center text-sm text-admin-muted-foreground">Nada com esse nome.</p>}
          {gruposMais.map((g) => (
            <div key={g.label}>
              <p className="mb-1 text-xs font-semibold text-admin-muted-foreground">{g.label}</p>
              <div className="divide-y divide-admin-border rounded-2xl border border-admin-border">
                {g.destinos.map((d) => {
                  const Icon = d.icon;
                  return (
                    <Link
                      key={d.href}
                      href={d.href}
                      target={d.externo ? "_blank" : undefined}
                      rel={d.externo ? "noopener noreferrer" : undefined}
                      aria-current={d.ativo ? "page" : undefined}
                      onClick={() => !d.externo && setMais(false)}
                      className={cn("flex min-h-12 items-center gap-3 px-3 text-sm font-bold", d.ativo && "bg-acao-suave")}
                    >
                      <Icon className="size-5" />
                      {d.titulo}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
          <Button variant="outline" className="h-12 text-admin-destructive" onClick={sair}>
            <LogOut /> Sair
          </Button>
        </DialogContent>
      </Dialog>

      <Busca aberta={busca} onOpenChange={setBusca} acoes={acoes} lojaSlug={lojaSlug} />
    </div>
  );
}

