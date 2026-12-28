"use client";

import { Megaphone, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { carregarSdkMeta, sdkMeta } from "@/components/app/sdkMeta";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Label } from "@/components/ui/shadcn/label";
import { emDias, totalDaCampanha, type Situacao } from "@/lib/ads/campanha";
import { formatMoney } from "@/lib/format";
import { DetalheCampanha, ListaCampanhas } from "./Campanhas";
import { CriarCampanha } from "./CriarCampanha";
import { useMetricas } from "./Metricas";
import { api, cartao, seletor, type Campanha, type Loja } from "./tipos";

interface Props extends Loja {
  lojaId: string;
  lojaSlug: string;
  nomeLoja: string;
  appId: string;
  configId: string;
  conexao: { conta_nome: string | null; pagina_nome: string | null } | null;
  campanhas: Campanha[];
}

type Ativos = { contas: { id: string; name: string }[]; paginas: { id: string; name: string }[] };

const PASSOS = [
  "Tenha uma Página no Facebook e uma conta de anúncios com forma de pagamento.",
  "Na janela segura da Meta, entre com o Facebook que cuida da Página e aceite os acessos.",
  "Escolha a conta e a Página da loja.",
];

export function Anuncios({ lojaId, lojaSlug, nomeLoja, appId, configId, conexao, campanhas, ...loja }: Props) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ativos, setAtivos] = useState<Ativos | null>(null);
  const [conta, setConta] = useState("");
  const [pagina, setPagina] = useState("");
  const [criando, setCriando] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState(30);
  const [pergunta, setPergunta] = useState<{ titulo: string; texto: string; botao: string; sim: () => void } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [conectando, setConectando] = useState(false);
  const escolhida = Boolean(conexao?.conta_nome && conexao.pagina_nome);
  const detalhe = campanhas.find((c) => c.id === aberta);

  useEffect(() => carregarSdkMeta(appId), [appId]);
  // recarregou no meio da criação: volta para o mesmo passo
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só existe no navegador
    if (escolhida && new URL(window.location.href).searchParams.has("criar")) setCriando(true);
  }, [escolhida]);

  async function chamar<T>(acao: string, dados: Record<string, unknown> = {}): Promise<T | null> {
    setOcupado(true);
    setErro(null);
    try {
      return await api<T>("/api/anuncios", { lojaId, acao, ...dados });
    } catch (e) {
      setErro((e as Error).message);
      return null;
    } finally {
      setOcupado(false);
    }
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

  function ativar(c: { id: string; nome: string; total: number; dias: number }) {
    setPergunta({
      titulo: `Publicar "${c.nome}"?`,
      texto: `Gasta no máximo ${formatMoney(c.total)}, em até ${emDias(c.dias)}, cobrados pela Meta na sua conta de anúncios.`,
      botao: "Publicar",
      sim: () => void fazer("ativar", { campanhaId: c.id, totalConfirmado: c.total }),
    });
  }

  const acao = (c: Campanha, s: Situacao) => {
    if (s === "encerrada" || s === "reprovada") return null;
    // com problema na Meta a campanha pode continuar ligada: o botão precisa permitir desligar
    const ligada = s === "ativa" || s === "analise" || (s === "problema" && c.ativa);
    return (
      <Button className="h-11" variant={ligada ? "outline" : "default"} disabled={ocupado}
        onClick={() => (ligada ? void fazer("pausar", { campanhaId: c.id }) : ativar({ id: c.id, nome: c.nome, total: totalDaCampanha(c), dias: c.dias }))}>
        {ligada ? "Pausar" : "Ativar"}
      </Button>
    );
  };

  return (
    <div className="space-y-4">
      {erro && <p role="alert" className="text-sm font-semibold text-admin-destructive">{erro}</p>}

      {criando ? (
        <CriarCampanha lojaId={lojaId} lojaSlug={lojaSlug} nomeLoja={nomeLoja} loja={loja} onFechar={() => setCriando(false)}
          onCriada={(c) => {
            setCriando(false);
            router.refresh();
            ativar(c);
          }} />
      ) : (
        <>
          {conexao && campanhas.length > 0 ? (
            <Desempenho lojaId={lojaId} ligacao={`${conexao.conta_nome}|${conexao.pagina_nome}`} campanhas={campanhas} detalhe={detalhe} periodo={periodo} onPeriodo={setPeriodo} onAbrir={setAberta} acao={acao}
              topo={escolhida && <Button className="h-11" onClick={() => setCriando(true)}><Plus className="size-4" /> Nova campanha</Button>} />
          ) : (
            <section className={`${cartao} flex flex-col items-center py-12 text-center`}>
              <span className="flex size-16 items-center justify-center rounded-full bg-admin-secondary"><Megaphone className="size-7" aria-hidden="true" /></span>
              <h2 className="text-lg font-bold">Anuncie no Instagram e no Facebook</h2>
              <ol className="grid w-full max-w-lg gap-2 sm:grid-cols-3">
                {["Tire a foto do lanche", "A IA monta o anúncio", "Confirme o valor e publique"].map((t, i) => (
                  <li key={t} className="rounded-2xl bg-admin-secondary p-3 text-sm font-bold"><span className="block text-2xl tabular-nums">{i + 1}</span>{t}</li>
                ))}
              </ol>
              {!conexao ? (
                <Button className="h-11" onClick={() => setPreparando(true)} disabled={conectando} aria-busy={conectando}>
                  {conectando ? "Conectando..." : "Conectar conta de anúncios"}
                </Button>
              ) : (
                escolhida && <Button className="h-11" onClick={() => setCriando(true)}><Plus className="size-4" /> Criar primeira campanha</Button>
              )}
            </section>
          )}

          {conexao && !detalhe && (
            <section className={cartao}>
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
            </section>
          )}
        </>
      )}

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

// componente à parte: os números só são buscados quando há campanha para mostrar
function Desempenho({ lojaId, ligacao, campanhas, detalhe, periodo, onPeriodo, onAbrir, acao, topo }: {
  lojaId: string;
  ligacao: string;
  campanhas: Campanha[];
  detalhe?: Campanha;
  periodo: number;
  onPeriodo: (d: number) => void;
  onAbrir: (id: string | null) => void;
  acao: (c: Campanha, s: Situacao) => React.ReactNode;
  topo: React.ReactNode;
}) {
  // a conta e a Página entram na chave: trocar qualquer uma busca os números de novo e tira o aviso antigo
  const consulta = useMetricas(lojaId, periodo, ligacao + campanhas.map((c) => c.id + c.ativa).join(), detalhe?.id);
  if (detalhe) return <DetalheCampanha c={detalhe} consulta={consulta} periodo={periodo} onPeriodo={onPeriodo} onVoltar={() => onAbrir(null)} acao={acao} />;
  return (
    <>
      <div className="flex justify-end">{topo}</div>
      <ListaCampanhas campanhas={campanhas} consulta={consulta} periodo={periodo} onPeriodo={onPeriodo} onAbrir={onAbrir} acao={acao} />
    </>
  );
}
