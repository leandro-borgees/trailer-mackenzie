"use client";

// Fluxo de assinatura do lojista: Plano -> Sua conta -> Pagamento. Desenhado no Lovable,
// portado em 2026-10-01. AINDA É SÓ INTERFACE: nenhuma conta é criada e nada é cobrado.
// TODO(integração): criar a conta do lojista + a loja (RPC criar_loja) e a assinatura no
// gateway; só então liberar o botão final. Depende de o dono definir planos, preços e cobrança.
import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronDown, Copy, CreditCard, Lock, QrCode, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { cn } from "@/lib/cn";
import { brl, periodos, planos, precoDoPlano, queryEscolha, tiposDeNegocio, type EscolhaAssinatura } from "@/lib/marketing/planos";
import { Logo } from "./SiteHeader";
import { BillingToggle, PlanCard } from "./Pricing";
import { PasswordInput } from "./PasswordInput";

const etapas = ["Plano", "Sua conta", "Pagamento"];

function Stepper({ current }: { current: number }) {
  return (
    <nav aria-label="Etapas da assinatura">
      <p className="text-sm font-bold text-admin-muted-foreground sm:hidden">
        Passo {current + 1} de 3 · <span className="text-admin-foreground">{etapas[current]}</span>
      </p>
      <div aria-hidden className="mt-1 grid w-40 grid-cols-3 gap-1 sm:hidden">
        {etapas.map((s, i) => (
          <span key={s} className={cn("h-1 rounded-full", i <= current ? "bg-acao" : "bg-admin-border")} />
        ))}
      </div>
      <ol className="hidden items-center gap-3 sm:flex">
        {etapas.map((s, i) => (
          <li key={s} className="flex items-center gap-3" aria-current={i === current ? "step" : undefined}>
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full text-sm font-extrabold",
                i < current ? "bg-admin-success-soft text-admin-success" : i === current ? "bg-mv-primario text-botao-texto" : "bg-admin-muted text-admin-muted-foreground",
              )}
            >
              {i < current ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={cn("text-sm font-bold", i === current ? "text-admin-foreground" : "text-admin-muted-foreground")}>{s}</span>
            {i < 2 && <span className="h-px w-10 bg-admin-border" />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function SignupShell({ step, children }: { step: number; children: ReactNode }) {
  return (
    <div className="admin-theme min-h-dvh overflow-x-clip bg-admin-background text-admin-foreground">
      <header className="mv-navy bg-mv-topo">
        <div className="mx-auto flex min-h-[72px] max-w-[1120px] items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Site" className="flex items-center gap-1">
            {[["Recursos", "recursos"], ["Planos", "planos"], ["Dúvidas", "duvidas"]].map(([l, a]) => (
              <Link key={a} href={`/mesaviva#${a}`} className="hidden min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-admin-muted-foreground no-underline hover:bg-admin-muted hover:text-navy md:flex">
                {l}
              </Link>
            ))}
            <Link href="/entrar" className="flex min-h-11 items-center rounded-lg px-3 text-sm font-bold text-navy no-underline hover:bg-admin-muted">
              Já tenho conta
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1120px] px-4 py-5 sm:px-6 sm:py-7">
        <div className="mb-5">
          <Stepper current={step} />
        </div>
        {children}
      </main>
    </div>
  );
}

function AvisoPreLancamento() {
  return (
    <p role="note" className="mt-6 flex gap-3 rounded-[9px] border border-admin-warning/40 bg-admin-warning-soft p-4 text-sm text-admin-warning-foreground">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>
        <b>Assinatura em pré-lançamento.</b> Ainda não estamos criando contas nem cobrando por aqui. Nada do que você preencher é enviado ou salvo.
      </span>
    </p>
  );
}

function PlanSummary({ escolha, collapsible }: { escolha: EscolhaAssinatura; collapsible?: boolean }) {
  const plan = planos.find((p) => p.id === escolha.plano)!;
  const per = periodos.find((p) => p.id === escolha.periodo)!;
  const price = precoDoPlano(plan, escolha.periodo);
  const [open, setOpen] = useState(!collapsible);
  return (
    <aside className="rounded-mv border border-admin-border bg-admin-card p-5 shadow-site" aria-label="Resumo do plano">
      <button type="button" disabled={!collapsible} onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
        <span>
          <span className="block text-xs font-bold text-admin-muted-foreground">Seu plano</span>
          <span className="text-lg font-extrabold">
            {plan.name} · {per.label}
          </span>
        </span>
        {collapsible ? (
          <span className="flex items-center gap-1 text-sm font-extrabold">
            {brl(price.total)}
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
          </span>
        ) : null}
      </button>
      {open && (
        <div className="mt-4 space-y-3 border-t border-admin-border pt-4 text-sm">
          <p className="flex justify-between gap-3">
            <span className="text-admin-muted-foreground">Valor por mês</span>
            <span className="font-bold">{brl(price.perMonth)}</span>
          </p>
          {price.discount > 0 && (
            <p className="flex justify-between gap-3 text-admin-success">
              <span>Economia</span>
              <span className="font-bold">
                -{Math.round(price.discount * 100)}% · {brl((plan.monthly - price.perMonth) * price.months)}
              </span>
            </p>
          )}
          <p className="flex justify-between gap-3">
            <span className="text-admin-muted-foreground">Pedidos digitais</span>
            <span className="text-right font-bold">{plan.ordersLabel.replace("pedidos digitais", "").trim()}</span>
          </p>
          <p className="flex items-baseline justify-between gap-3 border-t border-admin-border pt-3">
            <span className="font-bold">Total {price.months > 1 ? `(${price.months} meses)` : "hoje"}</span>
            <span className="text-2xl font-extrabold">{brl(price.total)}</span>
          </p>
          <ul className="space-y-1.5 pt-1">
            {plan.highlights.map((h) => (
              <li key={h} className="flex gap-2 text-admin-muted-foreground">
                <Check className="mt-0.5 size-4 shrink-0 text-admin-success" />
                {h}
              </li>
            ))}
          </ul>
          <p className="text-xs text-admin-muted-foreground">Valores ilustrativos.</p>
        </div>
      )}
    </aside>
  );
}

/* ---------- Passo 1: plano ---------- */
export function PassoPlano({ escolha }: { escolha: EscolhaAssinatura }) {
  const router = useRouter();
  const mudar = (parcial: Partial<EscolhaAssinatura>) =>
    router.replace(`/mesaviva/assinar?${queryEscolha({ ...escolha, ...parcial })}`, { scroll: false });
  const plan = planos.find((p) => p.id === escolha.plano)!;
  const price = precoDoPlano(plan, escolha.periodo);
  const continuar = `/mesaviva/assinar/conta?${queryEscolha(escolha)}`;
  return (
    <SignupShell step={0}>
      <div className="pb-28 lg:pb-0">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-[25px] font-extrabold tracking-tight sm:text-[28px]">Escolha seu plano.</h1>
            <p className="mt-2 text-admin-muted-foreground">Todos incluem iFood, cardápio próprio e Pix e cartão. Troque quando quiser.</p>
          </div>
          <BillingToggle value={escolha.periodo} onChange={(periodo) => mudar({ periodo })} />
        </div>
        <div role="radiogroup" aria-label="Planos" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {planos.map((p) => (
            <PlanCard key={p.id} plano={p} periodo={escolha.periodo} cta="select" selected={p.id === escolha.plano} onSelect={() => mudar({ plano: p.id })} />
          ))}
        </div>
        <div className="sticky bottom-4 z-20 mt-8 hidden items-center justify-between gap-6 rounded-mv border border-acao bg-admin-card p-4 shadow-site lg:flex">
          <p>
            <span className="font-extrabold">
              {plan.name} · {periodos.find((p) => p.id === escolha.periodo)!.label}
            </span>{" "}
            <span className="text-admin-muted-foreground">
              — {brl(price.perMonth)}/mês · total {brl(price.total)}
            </span>
          </p>
          <Button asChild className="h-11 rounded-[7px] px-8 font-bold">
            <Link href={continuar} className="no-underline">
              Continuar <ArrowRight />
            </Link>
          </Button>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-admin-border bg-admin-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <p className="min-w-0 text-sm">
            <span className="block truncate font-extrabold">{plan.name}</span>
            <span className="text-admin-muted-foreground">{brl(price.perMonth)}/mês</span>
          </p>
          <Button asChild className="h-12 shrink-0 rounded-lg px-6 font-bold">
            <Link href={continuar} className="no-underline">
              Continuar <ArrowRight />
            </Link>
          </Button>
        </div>
      </div>
    </SignupShell>
  );
}

/* ---------- Passo 2: conta ---------- */
function Campo({ id, label, className, ...props }: React.ComponentProps<typeof Input> & { id: string; label: string }) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="text-sm font-bold text-admin-foreground">{label}</Label>
      <Input id={id} required className="mt-2 h-11 rounded-[7px] text-base" {...props} />
    </div>
  );
}

export function PassoConta({ escolha }: { escolha: EscolhaAssinatura }) {
  const router = useRouter();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    router.push(`/mesaviva/assinar/pagamento?${queryEscolha(escolha)}`);
  };
  return (
    <SignupShell step={1}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="lg:sticky lg:top-6 lg:order-2">
          <div className="lg:hidden">
            <PlanSummary escolha={escolha} collapsible />
          </div>
          <div className="hidden lg:block">
            <PlanSummary escolha={escolha} />
          </div>
        </div>
        <form onSubmit={submit} className="min-w-0 lg:order-1">
          <h1 className="text-[25px] font-extrabold tracking-tight sm:text-[28px]">Crie sua conta.</h1>
          <p className="mt-2 text-admin-muted-foreground">Leva dois minutos. Depois é só montar o cardápio.</p>
          <AvisoPreLancamento />
          <fieldset className="mt-5 rounded-mv border border-admin-border bg-admin-card p-4 shadow-site sm:p-5">
            <legend className="px-1 text-base font-extrabold">Você</legend>
            <div className="grid gap-5 sm:grid-cols-2">
              <Campo id="nome" label="Nome" autoComplete="given-name" placeholder="Pedro" />
              <Campo id="sobrenome" label="Sobrenome" autoComplete="family-name" placeholder="Almeida" />
              <Campo id="email" label="E-mail" type="email" autoComplete="email" placeholder="voce@restaurante.com.br" />
              <Campo id="celular" label="Celular" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" />
              <div className="sm:col-span-2">
                <Label htmlFor="senha-conta" className="text-sm font-bold text-admin-foreground">Senha</Label>
                <PasswordInput id="senha-conta" placeholder="Mínimo de 8 caracteres" autoComplete="new-password" minLength={8} />
              </div>
            </div>
          </fieldset>
          <fieldset className="mt-4 rounded-mv border border-admin-border bg-admin-card p-4 shadow-site sm:p-5">
            <legend className="px-1 text-base font-extrabold">Seu negócio</legend>
            <div className="grid gap-5 sm:grid-cols-2">
              <Campo id="negocio" label="Nome do negócio" placeholder="Ex.: Lanchonete da Praça" className="sm:col-span-2" />
              <div>
                <Label htmlFor="tipo" className="text-sm font-bold text-admin-foreground">Tipo</Label>
                <select
                  id="tipo"
                  required
                  defaultValue=""
                  className="mt-2 h-11 w-full rounded-[7px] border border-admin-input bg-admin-card px-3 text-base focus-visible:ring-2 focus-visible:ring-admin-ring focus-visible:outline-none"
                >
                  <option value="" disabled>
                    Selecione
                  </option>
                  {tiposDeNegocio.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
              <Campo id="cidade" label="Cidade" autoComplete="address-level2" placeholder="São Paulo, SP" />
            </div>
          </fieldset>
          <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm leading-6">
            <input type="checkbox" required className="mt-1 size-5 shrink-0 accent-[var(--admin-primary)]" />
            <span>
              Li e aceito os <span className="font-bold underline">Termos de uso</span> e a <span className="font-bold underline">Política de privacidade</span>.
            </span>
          </label>
          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Button asChild variant="ghost" className="h-12 rounded-lg font-bold">
              <Link href={`/mesaviva/assinar?${queryEscolha(escolha)}`} className="no-underline">
                <ArrowLeft />
                Trocar plano
              </Link>
            </Button>
            <Button type="submit" className="h-11 rounded-[7px] px-8 font-bold">
              Ir para pagamento <ArrowRight />
            </Button>
          </div>
        </form>
      </div>
    </SignupShell>
  );
}

/* ---------- Passo 3: pagamento ---------- */
export function PassoPagamento({ escolha }: { escolha: EscolhaAssinatura }) {
  const [method, setMethod] = useState<"pix" | "cartao">("pix");
  const [copied, setCopied] = useState(false);
  const plan = planos.find((p) => p.id === escolha.plano)!;
  const total = precoDoPlano(plan, escolha.periodo).total;
  const pixExemplo = "00020126…exemplo-ilustrativo";
  const opcoes = [
    ["pix", QrCode, "Pix", "Aprovação na hora"],
    ["cartao", CreditCard, "Cartão", "Crédito, renovação automática"],
  ] as const;

  return (
    <SignupShell step={2}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="lg:sticky lg:top-6 lg:order-2">
          <div className="lg:hidden">
            <PlanSummary escolha={escolha} collapsible />
          </div>
          <div className="hidden lg:block">
            <PlanSummary escolha={escolha} />
          </div>
        </div>
        <form onSubmit={(e) => e.preventDefault()} className="min-w-0 lg:order-1">
          <h1 className="text-[25px] font-extrabold tracking-tight sm:text-[28px]">Pagamento.</h1>
          <p className="mt-2 text-admin-muted-foreground">Escolha como prefere pagar a assinatura.</p>
          <AvisoPreLancamento />
          <div role="radiogroup" aria-label="Forma de pagamento" className="mt-6 grid grid-cols-2 gap-3">
            {opcoes.map(([id, Icon, l, s]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={method === id}
                onClick={() => setMethod(id)}
                className={cn(
                  "flex min-h-20 items-center gap-3 rounded-mv border bg-admin-card p-4 text-left transition-colors focus-visible:ring-2 focus-visible:ring-admin-ring focus-visible:outline-none",
                  method === id ? "border-acao ring-1 ring-acao" : "border-admin-border hover:border-acao/50",
                )}
              >
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", method === id ? "bg-mv-primario text-botao-texto" : "bg-admin-muted")}>
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-extrabold">{l}</span>
                  <span className="block text-xs text-admin-muted-foreground">{s}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-4 rounded-mv border border-admin-border bg-admin-card p-4 shadow-site sm:p-5">
            {method === "pix" ? (
              <div className="grid items-center gap-6 sm:grid-cols-[180px_1fr]">
                <div className="mx-auto grid size-44 place-items-center rounded-xl border border-dashed border-admin-border bg-admin-background p-3 text-center text-xs font-semibold text-admin-muted-foreground" role="img" aria-label="Espaço do QR code Pix">
                  <span>
                    <QrCode className="mx-auto mb-2 size-8 text-admin-muted-foreground/60" />
                    O QR code aparece aqui
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="font-extrabold">Escaneie com o app do seu banco</p>
                  <p className="mt-1 text-sm text-admin-muted-foreground">Ou copie o código. O QR real é gerado quando a cobrança estiver conectada.</p>
                  <div className="mt-4 flex gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-lg bg-admin-muted px-3 py-3 text-xs">{pixExemplo}</code>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 shrink-0 rounded-lg"
                      onClick={() => {
                        void navigator.clipboard?.writeText(pixExemplo);
                        setCopied(true);
                      }}
                    >
                      <Copy />
                      {copied ? "Copiado" : "Copiar"}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2">
                <Campo id="cc-num" label="Número do cartão" inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" className="sm:col-span-2" />
                <Campo id="cc-nome" label="Nome impresso no cartão" autoComplete="cc-name" placeholder="PEDRO ALMEIDA" className="sm:col-span-2" />
                <Campo id="cc-val" label="Validade" autoComplete="cc-exp" placeholder="MM/AA" />
                <Campo id="cc-cvv" label="CVV" inputMode="numeric" autoComplete="cc-csc" placeholder="123" />
              </div>
            )}
          </div>
          <ul className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
            {([[Lock, "Pagamento seguro"], [ShieldCheck, "Dados criptografados"], [RotateCcw, "Cancele quando quiser"]] as const).map(([Icon, t]) => (
              <li key={t} className="flex items-center gap-2 rounded-xl bg-admin-muted/70 px-3 py-3 font-semibold">
                <Icon className="size-4 shrink-0 text-admin-success" />
                {t}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Button asChild variant="ghost" className="h-12 rounded-lg font-bold">
              <Link href={`/mesaviva/assinar/conta?${queryEscolha(escolha)}`} className="no-underline">
                <ArrowLeft />
                Voltar
              </Link>
            </Button>
            <Button type="submit" disabled className="h-11 rounded-[7px] px-8 font-bold">
              {method === "pix" ? "Finalizar assinatura" : `Pagar ${brl(total)}`} (em breve)
            </Button>
          </div>
        </form>
      </div>
    </SignupShell>
  );
}
