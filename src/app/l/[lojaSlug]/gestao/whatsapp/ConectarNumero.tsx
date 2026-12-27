"use client";

// Embedded Signup v4 (portado do Pulso): o popup da Meta devolve o code e os ids da conta.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";

type Sdk = {
  init: (p: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void;
  login: (cb: (r: { authResponse?: { code?: string } }) => void, p: Record<string, unknown>) => void;
};
const janela = () => window as unknown as { FB?: Sdk; fbAsyncInit?: () => void };

function carregarSdk(appId: string) {
  if (janela().FB || document.getElementById("facebook-jssdk")) return;
  janela().fbAsyncInit = () => janela().FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v25.0" });
  const s = document.createElement("script");
  s.id = "facebook-jssdk";
  s.src = "https://connect.facebook.net/pt_BR/sdk.js";
  s.async = true;
  s.onerror = () => s.remove();
  document.body.appendChild(s);
}

const PASSOS = [
  "Deixe à mão o celular com o WhatsApp Business atualizado.",
  "Na janela segura da Meta, entre com o Facebook de quem cuida da empresa.",
  "Informe o número e leia o QR code com o WhatsApp Business.",
];

export interface Conexao {
  appId: string;
  configId: string;
  numero: string | null;
  conectado: boolean;
}

export function ConectarNumero({ lojaId, conexao }: { lojaId: string; conexao: Conexao }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const dados = useRef<{ wabaId: string; phoneNumberId?: string; coexistencia: boolean } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const falha = useRef<string | null>(null);

  useEffect(() => {
    function receber(e: MessageEvent) {
      if (!/^https:\/\/([a-z]+\.)?facebook\.com$/.test(e.origin)) return;
      try {
        const m = JSON.parse(e.data);
        if (m?.type !== "WA_EMBEDDED_SIGNUP") return;
        if (m.event === "CANCEL" || m.event === "ERROR") {
          falha.current = m.data?.error_message ? `A Meta recusou: ${m.data.error_message}` : null;
          return;
        }
        if (!m.data?.waba_id) return;
        const coexistencia = m.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING";
        if (coexistencia || m.event === "FINISH") dados.current = { wabaId: m.data.waba_id, phoneNumberId: m.data.phone_number_id, coexistencia };
      } catch {
        // outra mensagem do facebook.com
      }
    }
    window.addEventListener("message", receber);
    // carregado antes do clique, senão o navegador bloqueia o popup
    carregarSdk(conexao.appId);
    return () => window.removeEventListener("message", receber);
  }, [conexao.appId]);

  async function chamar(init: RequestInit, url = "/api/whatsapp/conectar") {
    const r = await fetch(url, init).catch(() => null);
    setOcupado(false);
    if (r?.ok) return router.refresh();
    const corpo = (await r?.json().catch(() => null)) as { error?: string } | null;
    setErro(corpo?.error ?? "Não deu certo agora. Tente de novo.");
  }

  function conectar() {
    const sdk = janela().FB;
    if (!sdk) {
      carregarSdk(conexao.appId);
      return setErro("O login da Meta ainda está carregando. Desative bloqueadores e tente de novo.");
    }
    setErro(null);
    setOcupado(true);
    dados.current = null;
    falha.current = null;
    setPreparando(false);
    sdk.login(
      (r) => {
        const code = r.authResponse?.code;
        if (!code || !dados.current) {
          setOcupado(false);
          return setErro(falha.current ?? "A conexão não foi concluída. Toque em Conectar para tentar de novo.");
        }
        void chamar({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaId, code, ...dados.current }) });
      },
      {
        config_id: conexao.configId,
        response_type: "code",
        override_default_response_type: true,
        // coexistência: o número continua no app WhatsApp Business do celular
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  }

  function desconectar() {
    if (!window.confirm("Desconectar o número? O robô para de responder.")) return;
    setOcupado(true);
    void chamar({ method: "DELETE" }, `/api/whatsapp/conectar?lojaId=${lojaId}`);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 text-sm font-bold">{conexao.conectado ? `Conectado: ${conexao.numero ?? "número da loja"}` : "Nenhum número conectado"}</p>
      {conexao.conectado ? (
        <Button className="h-11" variant="outline" onClick={desconectar} disabled={ocupado}>
          Desconectar
        </Button>
      ) : (
        <Button className="h-11" onClick={() => setPreparando(true)} disabled={ocupado}>
          {ocupado ? "Conectando..." : "Conectar WhatsApp"}
        </Button>
      )}
      <Dialog open={preparando} onOpenChange={setPreparando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conectar o WhatsApp da loja</DialogTitle>
          </DialogHeader>
          <ol className="space-y-3 text-sm">
            {PASSOS.map((passo, i) => (
              <li key={passo} className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-admin-secondary font-bold tabular-nums">{i + 1}</span>
                <span className="pt-1">{passo}</span>
              </li>
            ))}
          </ol>
          <p className="text-sm font-semibold">O número continua funcionando no seu WhatsApp Business.</p>
          <Button className="h-11" onClick={conectar}>Continuar na janela da Meta</Button>
        </DialogContent>
      </Dialog>
      {erro && <p role="alert" className="w-full text-sm font-semibold text-admin-destructive">{erro}</p>}
    </div>
  );
}
