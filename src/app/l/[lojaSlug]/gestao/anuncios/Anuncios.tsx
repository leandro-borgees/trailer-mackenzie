"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { carregarSdkMeta, sdkMeta } from "@/components/app/sdkMeta";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { formatMoney } from "@/lib/format";

interface Props {
  lojaId: string;
  appId: string;
  configId: string;
  conexao: { conta_nome: string | null; pagina_nome: string | null } | null;
  campanhas: { id: string; nome: string; orcamento_dia: number; dias: number; ativa: boolean }[];
  produtos: { id: string; nome: string }[];
}

type Ativos = { contas: { id: string; name: string }[]; paginas: { id: string; name: string }[] };
type Numeros = { spend?: string; impressions?: string; reach?: string; clicks?: string };

const PASSOS = [
  "Tenha uma Página no Facebook e uma conta de anúncios com forma de pagamento.",
  "Na janela segura da Meta, entre com o Facebook que cuida da Página e aceite os acessos.",
  "Escolha a conta e a Página da loja.",
];

const cartao = "space-y-4 rounded-2xl border border-admin-border bg-admin-card p-5";
const seletor = "h-11 w-full rounded-md border border-admin-border bg-admin-card px-3 text-sm";

export function Anuncios({ lojaId, appId, configId, conexao, campanhas, produtos }: Props) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ativos, setAtivos] = useState<Ativos | null>(null);
  const [conta, setConta] = useState("");
  const [pagina, setPagina] = useState("");
  const [novo, setNovo] = useState({ produtoId: "", texto: "", orcamentoDia: "10", dias: "5", raioKm: "3" });
  const [numeros, setNumeros] = useState<Record<string, Numeros>>({});
  const [pergunta, setPergunta] = useState<{ titulo: string; texto: string; botao: string; sim: () => void } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [conectando, setConectando] = useState(false);
  const escolhida = Boolean(conexao?.conta_nome && conexao.pagina_nome);

  useEffect(() => carregarSdkMeta(appId), [appId]);

  async function chamar<T>(acao: string, dados: Record<string, unknown> = {}): Promise<T | null> {
    setOcupado(true);
    setErro(null);
    const r = await fetch("/api/anuncios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaId, acao, ...dados }) }).catch(() => null);
    const corpo = await r?.json().catch(() => null);
    setOcupado(false);
    if (r?.ok) return corpo as T;
    setErro(corpo?.error ?? "Não deu certo agora. Tente de novo.");
    return null;
  }

  async function fazer(acao: string, dados?: Record<string, unknown>) {
    const r = await chamar<{ aviso?: string }>(acao, dados);
    if (!r) return;
    if (r.aviso) setErro(r.aviso);
    router.refresh();
  }

  // já preenche quando só existe uma opção
  async function carregarAtivos() {
    const a = await chamar<Ativos>("ativos");
    if (!a) return;
    setConta(a.contas.length === 1 ? a.contas[0].id : "");
    setPagina(a.paginas.length === 1 ? a.paginas[0].id : "");
    setAtivos(a);
  }

  async function concluir(token: string) {
    if (await chamar("conectar", { token })) {
      router.refresh();
      await carregarAtivos();
    }
    setConectando(false);
  }

  function conectar() {
    const sdk = sdkMeta();
    if (!sdk) {
      carregarSdkMeta(appId);
      return setErro("O login da Meta ainda está carregando. Desative bloqueadores e tente de novo.");
    }
    setErro(null);
    setPreparando(false);
    setConectando(true);
    sdk.login(
      (r) => {
        const token = r.authResponse?.accessToken;
        if (token) return void concluir(token);
        setConectando(false);
        setErro("A conexão não foi concluída. Toque em Conectar para tentar de novo.");
      },
      { config_id: configId },
    );
  }

  function ativar(c: Props["campanhas"][number]) {
    const total = (Math.round(c.orcamento_dia * 100) * c.dias) / 100;
    setPergunta({
      titulo: `Ativar "${c.nome}"?`,
      texto: `Gasta no máximo ${formatMoney(total)}, em até ${c.dias} dias, cobrados pela Meta na sua conta de anúncios.`,
      botao: "Ativar",
      sim: () => void fazer("ativar", { campanhaId: c.id, totalConfirmado: total }),
    });
  }

  return (
    <div className="space-y-6">
      {erro && <p role="alert" className="text-sm font-semibold text-admin-destructive">{erro}</p>}

      <section className={cartao}>
        {!conexao ? (
          <Button className="h-11" onClick={() => setPreparando(true)} disabled={conectando} aria-busy={conectando}>
            {conectando ? "Conectando..." : "Conectar conta de anúncios"}
          </Button>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 text-sm font-bold">{escolhida ? `${conexao.conta_nome} · ${conexao.pagina_nome}` : "Conta conectada"}</p>
              <Button className="h-11" variant="outline" disabled={ocupado} onClick={() => setPergunta({ titulo: "Desconectar?", texto: "Os anúncios ativos são pausados.", botao: "Desconectar", sim: () => void fazer("desconectar") })}>Desconectar</Button>
            </div>
            {!ativos ? (
              <Button className="h-11" variant={escolhida ? "outline" : "default"} disabled={ocupado} onClick={() => void carregarAtivos()}>
                {escolhida ? "Trocar conta ou Página" : "Escolher conta e Página"}
              </Button>
            ) : (
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Label className="space-y-1">Conta de anúncios
                  <select className={seletor} value={conta} onChange={(e) => setConta(e.target.value)}>
                    <option value="">Escolha</option>
                    {ativos.contas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Label>
                <Label className="space-y-1">Página do Facebook
                  <select className={seletor} value={pagina} onChange={(e) => setPagina(e.target.value)}>
                    <option value="">Escolha</option>
                    {ativos.paginas.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </Label>
                <Button className="h-11" disabled={ocupado || !conta || !pagina} onClick={async () => { await fazer("escolher", { contaId: conta, paginaId: pagina }); setAtivos(null); }}>Salvar</Button>
              </div>
            )}
          </>
        )}
      </section>

      {escolhida && (
        <form className={cartao} onSubmit={(e) => { e.preventDefault(); void fazer("criar", novo); }}>
          <h2 className="font-bold">Novo anúncio</h2>
          <Label className="block space-y-1">Produto
            <select required className={seletor} value={novo.produtoId} onChange={(e) => setNovo({ ...novo, produtoId: e.target.value })}>
              <option value="">Escolha</option>
              {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </Label>
          <Label className="block space-y-1">Texto
            <Textarea required maxLength={500} value={novo.texto} onChange={(e) => setNovo({ ...novo, texto: e.target.value })} />
          </Label>
          <div className="grid grid-cols-3 gap-3">
            {([["orcamentoDia", "R$ por dia"], ["dias", "Dias"], ["raioKm", "Raio (km)"]] as const).map(([campo, rotulo]) => (
              <Label key={campo} className="space-y-1">{rotulo}
                <Input className="h-11" required type="number" min={1} inputMode="numeric" value={novo[campo]} onChange={(e) => setNovo({ ...novo, [campo]: e.target.value })} />
              </Label>
            ))}
          </div>
          <Button className="h-11" type="submit" disabled={ocupado}>Criar pausado</Button>
        </form>
      )}

      {campanhas.map((c) => {
        const n = numeros[c.id];
        return (
          <section key={c.id} className={cartao}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold">{c.nome}</p>
                <p className="text-sm tabular-nums">{c.ativa ? "Ativo" : "Pausado"} · até {formatMoney((Math.round(c.orcamento_dia * 100) * c.dias) / 100)} · {c.dias} dias</p>
              </div>
              <div className="flex gap-2">
                <Button className="h-11" variant="outline" disabled={ocupado || !conexao} onClick={async () => { const r = await chamar<Numeros>("resultado", { campanhaId: c.id }); if (r) setNumeros({ ...numeros, [c.id]: r }); }}>Resultado</Button>
                <Button className="h-11" disabled={ocupado || !conexao} onClick={() => (c.ativa ? void fazer("pausar", { campanhaId: c.id }) : ativar(c))}>{c.ativa ? "Pausar" : "Ativar"}</Button>
              </div>
            </div>
            {n && (
              <dl className="grid grid-cols-4 gap-2 text-center">
                {([["Gasto", formatMoney(Number(n.spend ?? 0))], ["Viram", n.reach ?? "0"], ["Exibições", n.impressions ?? "0"], ["Cliques", n.clicks ?? "0"]] as const).map(([rotulo, valor]) => (
                  <div key={rotulo}><dt className="text-xs">{rotulo}</dt><dd className="font-bold tabular-nums">{valor}</dd></div>
                ))}
              </dl>
            )}
          </section>
        );
      })}

      <Dialog open={preparando} onOpenChange={setPreparando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conectar a conta de anúncios</DialogTitle>
            <DialogDescription>Nenhum anúncio é cobrado sem você confirmar o valor.</DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 text-sm">
            {PASSOS.map((passo, i) => (
              <li key={passo} className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-admin-secondary font-bold tabular-nums">{i + 1}</span>
                <span className="pt-1">{passo}</span>
              </li>
            ))}
          </ol>
          <Button className="h-11" onClick={conectar}>Continuar na janela da Meta</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={pergunta !== null} onOpenChange={(aberto) => !aberto && setPergunta(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pergunta?.titulo}</DialogTitle>
            <DialogDescription>{pergunta?.texto}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button className="h-11" variant="outline" onClick={() => setPergunta(null)}>Voltar</Button>
            <Button className="h-11" onClick={() => { pergunta?.sim(); setPergunta(null); }}>{pergunta?.botao}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
