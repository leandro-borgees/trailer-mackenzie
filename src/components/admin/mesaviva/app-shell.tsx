"use client";

// Shell da Gestão — redesign "Balcão Vivo" (2026-10-01), portado do protótipo
// Lovable "Restaurant Hub" (src/components/admin/app-shell.tsx). Adaptações pro
// Next: next/link + usePathname, rotas em /l/{lojaSlug}/gestao, marca = nome real
// da loja, abrir/fechar ligado à lógica real (props), sem mock.
//  - lateral agrupada e recolhível (desktop), barra inferior + "Mais" (celular)
//  - faixa de status da loja (verde aberta / cinza fechada) e banner de fechada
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
  Utensils,
  X,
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
import { gruposNav, itemAtivo, localizarRota, type AdminNavItem } from "./nav";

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

function Marca({ nomeLoja, compacto }: { nomeLoja: string; compacto?: boolean }) {
  return (
    <div className={cn("flex h-16 shrink-0 items-center gap-3", compacto ? "justify-center" : "px-5")}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-admin-primary text-admin-primary-foreground">
        <Utensils className="size-[18px]" />
      </span>
      {!compacto && (
        <div className="min-w-0">
          <p className="truncate text-base font-extrabold leading-none text-admin-sidebar-foreground">{nomeLoja}</p>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.08em] text-admin-sidebar-muted">Gestão</p>
        </div>
      )}
    </div>
  );
}

function statusLoja(aberto: boolean | undefined, foraDoHorario: boolean | undefined) {
  if (aberto === undefined) return null;
  if (foraDoHorario) return { texto: "Fora do horário", detalhe: "Aberta, mas fora do horário", aberta: false };
  return aberto
    ? { texto: "Loja aberta", detalhe: "Recebendo pedidos", aberta: true }
    : { texto: "Loja fechada", detalhe: "Cardápio mostra “fechado agora”", aberta: false };
}

function StatusLoja({
  aberto,
  foraDoHorario,
  onToggle,
  compacto,
}: {
  aberto?: boolean;
  foraDoHorario?: boolean;
  onToggle?: () => void;
  compacto?: boolean;
}) {
  const st = statusLoja(aberto, foraDoHorario);
  if (!st) return null;
  if (compacto) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={aberto ? "Fechar loja" : "Abrir loja"}
        title={st.texto}
        className="mx-auto grid size-11 place-items-center rounded-lg hover:bg-admin-sidebar-accent"
      >
        <span className={cn("size-2.5 rounded-full", st.aberta ? "animate-breathe bg-admin-success" : "bg-admin-muted-foreground")} />
      </button>
    );
  }
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border p-3",
        st.aberta ? "border-admin-success/25 bg-admin-success-soft" : "border-admin-border bg-admin-muted",
      )}
    >
      <span className={cn("size-2.5 shrink-0 rounded-full", st.aberta ? "animate-breathe bg-admin-success" : "bg-admin-muted-foreground")} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold text-admin-sidebar-foreground">{st.texto}</p>
        <p className="truncate text-xs text-admin-sidebar-muted">{st.detalhe}</p>
      </div>
      <Switch aria-label="Alterar status da loja" checked={!!aberto} onCheckedChange={() => onToggle?.()} />
    </div>
  );
}

function Menu({
  grupos,
  pathname,
  compacto,
  fechar,
}: {
  grupos: ReturnType<typeof gruposNav>;
  pathname: string;
  compacto?: boolean;
  fechar?: () => void;
}) {
  const atual = localizarRota(grupos, pathname)?.item.href;
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Navegação principal">
      {grupos.map((grupo) => (
        <div key={grupo.label}>
          {compacto ? (
            <div className="mx-3 mb-2 h-px bg-admin-sidebar-border" />
          ) : (
            <p className="mb-1.5 px-3 text-[11px] font-extrabold uppercase tracking-[0.08em] text-admin-sidebar-muted">
              {grupo.label}
            </p>
          )}
          <div className="space-y-0.5">
            {grupo.items.map((item) => {
              const ativo = item.href === atual;
              const Icon = item.icon;
              const classe = cn(
                "relative flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-bold transition-colors",
                compacto && "justify-center px-0",
                item.emBreve
                  ? "cursor-default text-admin-sidebar-muted/60"
                  : ativo
                    ? "bg-admin-sidebar-accent text-admin-primary"
                    : "text-admin-sidebar-muted hover:bg-admin-sidebar-accent/70 hover:text-admin-sidebar-foreground",
              );
              const conteudo = (
                <>
                  {ativo && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-admin-primary" />}
                  <Icon className="size-[18px] shrink-0" strokeWidth={1.9} />
                  {!compacto && <span className="flex-1 truncate text-left">{item.label}</span>}
                  {!compacto && item.emBreve && (
                    <span className="text-[10px] font-bold uppercase tracking-wide">em breve</span>
                  )}
                </>
              );
              if (item.emBreve) {
                return (
                  <button key={item.href} type="button" className={classe} aria-disabled="true" title={item.label} onClick={(e) => e.preventDefault()}>
                    {conteudo}
                  </button>
                );
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={fechar}
                  title={compacto ? item.label : undefined}
                  aria-current={ativo ? "page" : undefined}
                  className={classe}
                >
                  {conteudo}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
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
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-admin-ink text-xs font-extrabold text-admin-ink-foreground">
            {iniciais(nomeAdmin)}
          </span>
          {!compacto && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-admin-sidebar-foreground">{nomeAdmin}</span>
                <span className="block truncate text-xs text-admin-sidebar-muted">{nomeLoja}</span>
              </span>
              <MoreVertical className="size-4 text-admin-sidebar-muted" />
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
      <DialogContent className="top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Buscar ou executar</DialogTitle>
        <div className="flex items-center gap-3 border-b border-admin-border px-4">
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
              <p className="px-3 pb-1 pt-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-admin-muted-foreground">{g}</p>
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
                        i === indice ? "bg-admin-primary-soft text-admin-primary" : "text-admin-foreground",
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
  aberto,
  foraDoHorario,
  onToggleAberto,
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
  const grupos = useMemo(() => gruposNav(lojaSlug), [lojaSlug]);
  const todos = useMemo(() => grupos.flatMap((g) => g.items), [grupos]);
  const rota = localizarRota(grupos, pathname);
  const st = statusLoja(aberto, foraDoHorario);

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
    const porAtalho = new Map(todos.filter((i) => i.atalho && !i.emBreve).map((i) => [i.atalho!, i.href]));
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
        if (item.emBreve) continue;
        lista.push({
          id: item.href,
          rotulo: item.label,
          grupo: "Ir para",
          icon: item.icon,
          atalho: item.atalho,
          executar: () => router.push(item.href),
        });
      }
    }
    return lista;
  }, [grupos, aberto, onToggleAberto, sair, router]);

  const abas = [todos[0], todos[1], todos[3]]; // Início, Pedidos, Cardápio
  const abaAtiva = abas.some((a) => a.href === rota?.item.href);

  return (
    <div className="admin-theme min-h-screen bg-admin-background text-admin-foreground">
      <div
        aria-hidden
        className={cn("fixed inset-x-0 top-0 z-40 h-[3px]", st?.aberta ? "bg-admin-success" : "bg-admin-muted-foreground/40")}
      />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-admin-sidebar-border bg-admin-sidebar transition-[width] duration-200 md:flex",
          recolhido ? "w-[72px]" : "w-64",
        )}
      >
        <Marca nomeLoja={nomeLoja} compacto={recolhido} />
        <Menu grupos={grupos} pathname={pathname} compacto={recolhido} />
        <div className="space-y-2 border-t border-admin-sidebar-border p-3">
          <StatusLoja aberto={aberto} foraDoHorario={foraDoHorario} onToggle={onToggleAberto} compacto={recolhido} />
          <MenuUsuario nomeAdmin={nomeAdmin} nomeLoja={nomeLoja} compacto={recolhido} />
          <button
            type="button"
            onClick={alternarRecolhido}
            aria-label={recolhido ? "Expandir menu" : "Recolher menu"}
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg text-xs font-bold text-admin-sidebar-muted hover:bg-admin-sidebar-accent"
          >
            {recolhido ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Recolher</>}
          </button>
        </div>
      </aside>

      <div className={cn("transition-[padding] duration-200", recolhido ? "md:pl-[72px]" : "md:pl-64")}>
        <header className="sticky top-0 z-20 border-b border-admin-border bg-admin-background/90 backdrop-blur">
          {aberto === false && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-admin-ink px-4 py-2.5 text-sm text-admin-ink-foreground sm:px-6 lg:px-8">
              <p>
                <b>Loja fechada.</b> <span className="text-admin-ink-muted">O cardápio mostra “fechado agora” e não aceita pedidos.</span>
              </p>
              {onToggleAberto && (
                <Button size="sm" className="h-9" onClick={onToggleAberto}>Abrir agora</Button>
              )}
            </div>
          )}
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-admin-primary text-admin-primary-foreground md:hidden">
                <Utensils className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-extrabold uppercase tracking-[0.08em] text-admin-muted-foreground">
                  {rota?.grupo.label ?? "Painel"}
                </p>
                <p className="truncate text-sm font-extrabold">
                  {nomeLoja} <span className="font-semibold text-admin-muted-foreground">· {rota?.item.label ?? "Início"}</span>
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setBusca(true)}
                className="hidden h-10 w-60 items-center gap-2 rounded-lg border border-admin-border bg-admin-card px-3 text-sm text-admin-muted-foreground hover:border-admin-primary/40 lg:flex"
              >
                <Search className="size-4" />
                <span className="flex-1 text-left">Buscar ou executar…</span>
                <kbd className="flex items-center gap-0.5 rounded border border-admin-border bg-admin-muted px-1.5 text-[11px] font-bold">
                  <CommandIcon className="size-3" />K
                </kbd>
              </button>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Buscar" onClick={() => setBusca(true)}>
                <Search />
              </Button>
              {st && (
                <div className="flex items-center gap-2 rounded-full border border-admin-border bg-admin-card py-1 pl-3 pr-2 md:hidden">
                  <span className={cn("size-2 rounded-full", st.aberta ? "animate-breathe bg-admin-success" : "bg-admin-muted-foreground")} />
                  <Switch aria-label="Alterar status da loja" checked={!!aberto} onCheckedChange={() => onToggleAberto?.()} />
                </div>
              )}
              {st && (
                <span
                  className={cn(
                    "hidden items-center gap-2 rounded-full px-3 py-1.5 text-xs font-extrabold md:flex",
                    st.aberta ? "bg-admin-success-soft text-admin-success" : "bg-admin-muted text-admin-muted-foreground",
                  )}
                >
                  <span className={cn("size-2 rounded-full", st.aberta ? "animate-breathe bg-admin-success" : "bg-admin-muted-foreground")} />
                  {st.aberta ? "Aberta" : st.texto}
                </span>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-4 pb-28 sm:p-6 md:pb-10 lg:p-8">{children}</main>
      </div>

      <nav
        aria-label="Navegação rápida"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-admin-border bg-admin-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {abas.map((item) => {
          const ativo = item.href === rota?.item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-extrabold",
                ativo ? "text-admin-primary" : "text-admin-muted-foreground",
              )}
            >
              {ativo && <span className="absolute top-0 h-[3px] w-10 rounded-b-full bg-admin-primary" />}
              <Icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMais(true)}
          className={cn(
            "flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-extrabold",
            !abaAtiva ? "text-admin-primary" : "text-admin-muted-foreground",
          )}
        >
          <LayoutGrid className="size-5" />
          Mais
        </button>
      </nav>

      {mais && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button aria-label="Fechar" className="absolute inset-0 bg-admin-overlay" onClick={() => setMais(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-admin-border bg-admin-card pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_32px_oklch(0.22_0.018_25/18%)]">
            <div className="sticky top-0 flex items-center justify-between bg-admin-card px-4 py-4">
              <p className="text-xl font-extrabold">Todas as áreas</p>
              <Button variant="ghost" size="icon" aria-label="Fechar" onClick={() => setMais(false)}>
                <X />
              </Button>
            </div>
            <div className="space-y-5 px-4 pb-8">
              <StatusLoja aberto={aberto} foraDoHorario={foraDoHorario} onToggle={onToggleAberto} />
              {grupos.map((g) => (
                <div key={g.label}>
                  <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-admin-muted-foreground">{g.label}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {g.items.map((item) => {
                      const Icon = item.icon;
                      const ativo = itemAtivo(item, pathname) && item.href === rota?.item.href;
                      const classe = cn(
                        "flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border px-1 text-center text-xs font-bold",
                        item.emBreve
                          ? "border-admin-border text-admin-muted-foreground/60"
                          : ativo
                            ? "border-admin-primary bg-admin-primary-soft text-admin-primary"
                            : "border-admin-border bg-admin-card",
                      );
                      return item.emBreve ? (
                        <div key={item.href} className={classe} aria-disabled="true">
                          <Icon className="size-5" />
                          {item.label}
                          <span className="-mt-1 text-[9px] uppercase">em breve</span>
                        </div>
                      ) : (
                        <Link key={item.href} href={item.href} onClick={() => setMais(false)} className={classe}>
                          <Icon className="size-5" />
                          {item.label}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={sair}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-admin-border text-sm font-bold text-admin-destructive"
              >
                <LogOut className="size-4" /> Sair
              </button>
            </div>
          </div>
        </div>
      )}

      <Busca aberta={busca} onOpenChange={setBusca} acoes={acoes} />
    </div>
  );
}

