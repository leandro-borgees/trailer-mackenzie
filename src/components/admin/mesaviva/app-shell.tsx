"use client";

// Casca da Gestão (identidade H3 Clara, redesenho de 22/12/2026). Uso: docs/redesign/base-painel.md.
//  - lateral com 8 áreas (computador), barra inferior + "Mais" (celular)
//  - topo: chave da loja em todas as telas, busca e assistente; abaixo, as abas da área
//  - busca/atalhos Ctrl+K e G + tecla
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronsLeft,
  ChevronsRight,
  Command as CommandIcon,
  CornerDownLeft,
  LayoutGrid,
  LogOut,
  MoreVertical,
  Power,
  Search,
  Sparkles,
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
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { AvisoPagamento } from "@/components/admin/AvisoPagamento";
import { EVENTO_ABRIR_ASSISTENTE, useGestao } from "./gestao-context";
import { abaAtiva, gruposNav, localizarRota, type AdminAba, type AdminNavItem } from "./nav";

export type { AdminNavItem } from "./nav";

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
}

function useSair() {
  const router = useRouter();
  return useCallback(async () => {
    if (isSupabaseConfigured) {
      const { createClient } = await import("@/lib/supabase/client");
      await createClient().auth.signOut();
    }
    router.push("/mesaviva/entrar");
  }, [router]);
}

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function SeloMarca({ nomeLoja }: { nomeLoja: string }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-[10px] rounded-br-none bg-lilas text-xs font-extrabold text-lilas-texto">
      {iniciais(nomeLoja)}
    </span>
  );
}

function Marca({ nomeLoja, compacto }: { nomeLoja: string; compacto?: boolean }) {
  return (
    <div className={cn("flex h-14 shrink-0 items-center gap-2.5 border-b border-admin-sidebar-border", compacto ? "justify-center" : "px-3")}>
      <SeloMarca nomeLoja={nomeLoja} />
      {!compacto && <p className="line-clamp-2 min-w-0 text-sm font-extrabold leading-tight">{nomeLoja}</p>}
    </div>
  );
}

function statusLoja(aberto: boolean | undefined, foraDoHorario: boolean | undefined) {
  if (aberto === undefined) return null;
  // a cor do texto acompanha a situação
  if (foraDoHorario) return { texto: "Fora do horário", cor: "text-sit-pendente", ponto: "bg-sit-pendente", fundo: "bg-sit-pendente-suave" };
  return aberto
    ? { texto: "Loja aberta", cor: "text-sit-pronto", ponto: "bg-sit-pronto", fundo: "bg-sit-pronto-suave" }
    : { texto: "Loja fechada", cor: "text-sit-erro", ponto: "bg-sit-erro", fundo: "bg-sit-erro-suave" };
}

/** A chave da loja: fica no topo de todas as telas. */
function ChaveLoja({ aberto, foraDoHorario, onToggle }: { aberto?: boolean; foraDoHorario?: boolean; onToggle?: () => void }) {
  const st = statusLoja(aberto, foraDoHorario);
  if (!st) return null;
  return (
    <label className={cn("flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full pl-3 pr-2", st.fundo)}>
      <span className={cn("size-2 rounded-full", st.ponto)} aria-hidden />
      <span className={cn("whitespace-nowrap text-xs font-extrabold sm:text-sm", st.cor)}>{st.texto}</span>
      <Switch aria-label="Alterar status da loja" checked={!!aberto} onCheckedChange={() => onToggle?.()} />
    </label>
  );
}

function Menu({
  grupos,
  pathname,
  compacto,
}: {
  grupos: ReturnType<typeof gruposNav>;
  pathname: string;
  compacto?: boolean;
}) {
  const atual = localizarRota(grupos, pathname)?.item.href;
  return (
    <nav className="flex-1 space-y-2 overflow-y-auto px-2 py-2" aria-label="Navegação principal">
      {grupos.map((grupo) => (
        <div key={grupo.label}>
          {compacto ? (
            <div className="mx-2 mb-2 h-px bg-admin-sidebar-border" />
          ) : (
            <p className="px-3 pb-0.5 text-xs font-semibold text-admin-sidebar-muted">{grupo.label}</p>
          )}
          <div className="space-y-0.5">
            {grupo.items.map((item) => {
              const ativo = item.href === atual;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={compacto ? item.label : undefined}
                  aria-label={compacto ? item.label : undefined}
                  aria-current={ativo ? "page" : undefined}
                  className={cn(
                    "flex min-h-9 w-full items-center gap-3 rounded-[10px] px-3 text-sm font-bold",
                    compacto && "justify-center px-0",
                    ativo ? "bg-admin-sidebar-accent text-admin-sidebar-accent-foreground" : "text-admin-sidebar-foreground hover:bg-admin-muted",
                  )}
                >
                  <Icon className="size-[18px] shrink-0" strokeWidth={1.9} />
                  {!compacto && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

/** Abas da área atual: fileira rolável; em "Ajustes" vira sub-menu à esquerda no computador. */
function AbasArea({ abas, pathname, lateral }: { abas: AdminAba[]; pathname: string; lateral?: boolean }) {
  return (
    <nav
      aria-label="Seções desta área"
      className={cn(
        "flex gap-1 overflow-x-auto border-b border-admin-border bg-admin-card px-3 sm:px-5",
        lateral && "lg:sticky lg:top-[76px] lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-visible lg:rounded-xl lg:border lg:p-2",
      )}
    >
      {abas.map((aba) => {
        const ativo = abaAtiva(aba, pathname);
        const classe = cn(
          "flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-[3px] px-3 text-sm font-bold focus-visible:-outline-offset-2",
          ativo ? "border-admin-foreground text-admin-foreground" : "border-transparent text-admin-muted-foreground hover:text-admin-foreground",
          lateral && "lg:min-h-10 lg:rounded-lg lg:border-b-0",
          lateral && ativo && "lg:bg-admin-muted",
        );
        return aba.emBreve ? (
          <span key={aba.href} className={cn(classe, "opacity-50")} aria-disabled="true">
            {aba.label} (em breve)
          </span>
        ) : (
          <Link key={aba.href} href={aba.href} aria-current={ativo ? "page" : undefined} className={classe}>
            {aba.label}
          </Link>
        );
      })}
    </nav>
  );
}

function MenuUsuario({ nomeAdmin, nomeLoja, compacto }: { nomeAdmin: string; nomeLoja: string; compacto?: boolean }) {
  const sair = useSair();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            "flex min-h-11 w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-admin-sidebar-accent",
            compacto && "justify-center",
          )}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-admin-muted text-xs font-extrabold text-admin-foreground">
            {iniciais(nomeAdmin)}
          </span>
          {!compacto && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-admin-sidebar-foreground">{nomeAdmin}</span>
                <span className="block truncate text-xs text-admin-sidebar-muted">{nomeLoja}</span>
              </span>
              <MoreVertical className="size-4 shrink-0 text-admin-sidebar-muted" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-52">
        <DropdownMenuLabel>Minha conta</DropdownMenuLabel>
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
}: {
  aberta: boolean;
  onOpenChange: (v: boolean) => void;
  acoes: AcaoBusca[];
}) {
  const [consulta, setConsulta] = useState("");
  const [indice, setIndice] = useState(0);
  const filtradas = useMemo(() => {
    const q = normalizar(consulta.trim());
    return q ? acoes.filter((a) => normalizar(`${a.rotulo} ${a.grupo}`).includes(q)) : acoes;
  }, [acoes, consulta]);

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
      <DialogContent className="top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0 max-sm:bottom-auto max-sm:top-0 max-sm:rounded-b-2xl max-sm:rounded-t-none max-sm:p-0">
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
            placeholder="Ir para uma tela ou executar uma ação…"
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
                        <kbd className="rounded border border-admin-border bg-admin-muted px-1.5 text-[11px] font-bold text-admin-muted-foreground">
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
  const [busca, setBusca] = useState(false);
  const [recolhido, setRecolhido] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const sair = useSair();
  const gestao = useGestao();
  const aberto = abertoProp ?? gestao?.aberto;
  const foraDoHorario = foraProp ?? gestao?.foraDoHorario;
  const onToggleAberto = onToggleProp ?? gestao?.alternarAberto;
  const grupos = useMemo(() => gruposNav(lojaSlug), [lojaSlug]);
  const todos = useMemo(() => grupos.flatMap((g) => g.items), [grupos]);
  const rota = localizarRota(grupos, pathname);
  const abas = rota?.item.abas;
  const lateral = rota?.item.lateral;

  // preferência do menu recolhido, por aparelho
  useEffect(() => {
    try {
      // lê a preferência só depois de montar (no servidor não há localStorage)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem("gestao-menu-recolhido") === "1") setRecolhido(true);
    } catch {}
  }, []);
  function alternarRecolhido() {
    setRecolhido((v) => {
      try {
        localStorage.setItem("gestao-menu-recolhido", v ? "0" : "1");
      } catch {}
      return !v;
    });
  }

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
    const lista: AcaoBusca[] = [];
    if (aberto !== undefined && onToggleAberto) {
      lista.push({
        id: "acao-loja",
        rotulo: aberto ? "Fechar a loja agora" : "Abrir a loja agora",
        grupo: "Ações rápidas",
        icon: Power,
        executar: onToggleAberto,
      });
    }
    lista.push({ id: "acao-sair", rotulo: "Sair da conta", grupo: "Ações rápidas", icon: LogOut, executar: sair });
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
    return lista;
  }, [grupos, aberto, onToggleAberto, sair, router]);

  // Início, Pedidos, Cardápio
  const barra = [todos[0], todos[1], todos[2]];
  const naBarra = barra.some((a) => a.href === rota?.item.href);

  return (
    <div className="admin-theme min-h-screen bg-admin-background text-admin-foreground">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-admin-sidebar-border bg-admin-sidebar md:flex",
          recolhido ? "w-[68px]" : "w-[216px]",
        )}
      >
        <Marca nomeLoja={nomeLoja} compacto={recolhido} />
        <Menu grupos={grupos} pathname={pathname} compacto={recolhido} />
        <div className={cn("flex items-center gap-1 border-t border-admin-sidebar-border p-2", recolhido && "flex-col")}>
          <div className="min-w-0 flex-1">
            <MenuUsuario nomeAdmin={nomeAdmin} nomeLoja={nomeLoja} compacto={recolhido} />
          </div>
          <button
            type="button"
            onClick={alternarRecolhido}
            aria-label={recolhido ? "Expandir menu" : "Recolher menu"}
            title={recolhido ? "Expandir menu" : "Recolher menu"}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-admin-sidebar-muted hover:bg-admin-muted"
          >
            {recolhido ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>
        </div>
      </aside>

      <div className={recolhido ? "md:pl-[68px]" : "md:pl-[216px]"}>
        <header className="sticky top-0 z-20 border-b border-admin-border bg-admin-card">
          <div className="flex h-14 items-center gap-2 px-3 sm:px-5">
            <span className="md:hidden">
              <SeloMarca nomeLoja={nomeLoja} />
            </span>
            <ChaveLoja aberto={aberto} foraDoHorario={foraDoHorario} onToggle={onToggleAberto} />
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => setBusca(true)}
                className="hidden h-10 w-64 items-center gap-2 rounded-[10px] bg-admin-muted px-3 text-sm text-admin-muted-foreground lg:flex"
              >
                <Search className="size-4" />
                <span className="flex-1 text-left">Buscar ou executar…</span>
                <kbd className="flex items-center gap-0.5 rounded border border-admin-border bg-admin-card px-1.5 text-[11px] font-bold">
                  <CommandIcon className="size-3" />K
                </kbd>
              </button>
              <Button variant="ghost" size="icon" className="size-11 lg:hidden" aria-label="Buscar" onClick={() => setBusca(true)}>
                <Search />
              </Button>
              {gestao?.temAssistente && (
                <Button
                  variant="outline"
                  className="h-11 min-w-11 px-3"
                  aria-label="Assistente"
                  onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_ASSISTENTE))}
                >
                  <Sparkles />
                  <span className="hidden sm:inline">Assistente</span>
                </Button>
              )}
            </div>
          </div>
        </header>
        {aberto === false && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-sit-erro-suave px-3 py-2 text-sm text-sit-erro sm:px-5">
            <p>
              <b>Loja fechada.</b> O cardápio mostra “fechado agora” e não aceita pedidos.
            </p>
            {onToggleAberto && (
              <Button size="sm" onClick={onToggleAberto}>Abrir agora</Button>
            )}
          </div>
        )}
        {gestao && !gestao.recebePagamento && <AvisoPagamento lojaSlug={lojaSlug} />}
        {abas && !lateral && <AbasArea abas={abas} pathname={pathname} />}
        <div
          className={cn(
            "mx-auto max-w-[1248px]",
            lateral && "max-w-[1440px] lg:grid lg:grid-cols-[180px_minmax(0,1fr)] lg:items-start lg:gap-2 lg:pl-5 lg:pt-5",
          )}
        >
          {abas && lateral && <AbasArea abas={abas} pathname={pathname} lateral />}
          {/* o espaço no fim deixa o botão de chat do iFood fora das últimas linhas */}
          <main className={cn("min-w-0 p-3 pb-40 sm:p-5 sm:pb-40 md:pb-24", lateral && "lg:pt-0")}>{children}</main>
        </div>
      </div>

      <nav
        aria-label="Navegação rápida"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t border-admin-border bg-admin-card p-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] md:hidden"
      >
        {barra.map((item) => {
          const ativo = item.href === rota?.item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={ativo ? "page" : undefined}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold",
                ativo ? "bg-admin-foreground text-admin-card" : "text-admin-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMais(true)}
          className={cn(
            "flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold",
            !naBarra ? "bg-admin-foreground text-admin-card" : "text-admin-muted-foreground",
          )}
        >
          <LayoutGrid className="size-5" />
          Mais
        </button>
      </nav>

      <Dialog open={mais} onOpenChange={setMais}>
        <DialogContent className="max-h-[88dvh] gap-4 overflow-y-auto p-4 md:hidden">
          <DialogTitle>Todas as áreas</DialogTitle>
          {grupos.map((g) => (
            <div key={g.label}>
              <p className="mb-1 text-xs font-semibold text-admin-muted-foreground">{g.label}</p>
              <div className="divide-y divide-admin-border rounded-xl border border-admin-border">
                {g.items.flatMap((item) =>
                  (item.abas ?? [{ href: item.href, titulo: item.label, exact: item.exact, emBreve: false }]).map((destino) => {
                    const Icon = item.icon;
                    const ativo = abaAtiva(destino, pathname);
                    const classe = cn("flex min-h-12 items-center gap-3 px-3 text-sm font-bold", ativo && "bg-admin-muted");
                    return destino.emBreve ? (
                      <div key={destino.href} className={cn(classe, "opacity-50")} aria-disabled="true">
                        <Icon className="size-5" />
                        {destino.titulo} (em breve)
                      </div>
                    ) : (
                      <Link key={destino.href} href={destino.href} onClick={() => setMais(false)} className={classe}>
                        <Icon className="size-5" />
                        {destino.titulo}
                      </Link>
                    );
                  }),
                )}
              </div>
            </div>
          ))}
          <Button variant="outline" className="h-12 text-admin-destructive" onClick={sair}>
            <LogOut /> Sair
          </Button>
        </DialogContent>
      </Dialog>

      <Busca aberta={busca} onOpenChange={setBusca} acoes={acoes} />
    </div>
  );
}

