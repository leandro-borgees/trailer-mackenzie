"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import { ConviteInstalar } from "@/components/app/ConviteInstalar";
import { useGestao } from "@/components/admin/mesaviva/gestao-context";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { conviteSilenciado } from "@/lib/app/instalacao";
import { useInstalacao } from "@/lib/app/instalacao-client";
import { estadoDoAviso } from "@/lib/push/estado-aviso";
import { pushSuportado } from "@/lib/push/push-client";
import { ativarAvisosPainel, avisosPainelAtivos, desativarAvisosPainel } from "@/lib/push/push-painel";

const semAssinatura = () => () => {};

function dispensadoHaPouco(chave: string) {
  try {
    const v = localStorage.getItem(`app-convite:${chave}`);
    return conviteSilenciado(v ? Number(v) : null, Date.now());
  } catch {
    return false;
  }
}

/** Instalar o painel e ligar o aviso de pedido neste aparelho. No Início (`fixo` falso) some quando
 * está tudo pronto ou dispensado; em Configurações fica sempre. */
export function CartaoAppPainel({ fixo = false }: { fixo?: boolean }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const lojaId = useGestao()?.lojaId ?? null;
  const { ambiente } = useInstalacao();
  const chave = `painel:${lojaSlug}`;
  const silenciado = useSyncExternalStore(semAssinatura, () => dispensadoHaPouco(chave), () => true);
  const [dispensado, setDispensado] = useState(false);
  const [inscrito, setInscrito] = useState<boolean | null>(null);
  const [mudouPermissao, setMudouPermissao] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    void (lojaId ? avisosPainelAtivos(lojaId) : Promise.resolve(false))
      .catch(() => false)
      .then((v) => {
        if (vivo) setInscrito(v);
      });
    return () => {
      vivo = false;
    };
  }, [lojaId]);

  if (!ambiente || inscrito === null) return null;

  const estado = estadoDoAviso({
    suportado: pushSuportado() && "Notification" in window,
    ambiente,
    permissao: "Notification" in window ? Notification.permission : "default",
    inscrito,
  });
  if (!fixo && (silenciado || dispensado || (ambiente === "instalado" && estado === "ligado"))) return null;

  async function alternar(ligar: boolean) {
    if (!lojaId) return; // demonstração: não grava
    setErro(null);
    setOcupado(true);
    try {
      await (ligar ? ativarAvisosPainel(lojaId) : desativarAvisosPainel(lojaId));
      setInscrito(ligar);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo. Tente de novo.");
    } finally {
      setOcupado(false);
      setMudouPermissao(mudouPermissao + 1); // relê Notification.permission
    }
  }

  function dispensar() {
    setDispensado(true);
    try {
      localStorage.setItem(`app-convite:${chave}`, String(Date.now()));
    } catch {
      // sem armazenamento: some só até recarregar
    }
  }

  return (
    <Panel id="aplicativo">
      <PanelHeader title="Painel no celular" />
      <div className="space-y-3 p-4">
        <ConviteInstalar chave={chave} fixo rotuloBotao="Instalar o painel" />

        {estado === "desligado" && (
          <Button type="button" className="h-11" disabled={ocupado} onClick={() => void alternar(true)}>
            Ativar avisos de pedido neste aparelho
          </Button>
        )}
        {estado === "ligado" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-bold">Avisos de pedido ligados neste aparelho.</p>
            <Button type="button" variant="outline" className="h-11" disabled={ocupado} onClick={() => void alternar(false)}>
              Desligar
            </Button>
          </div>
        )}
        {estado === "instalar_antes" && <p className="text-sm">No iPhone ou iPad, instale primeiro e abra pelo ícone para ligar os avisos.</p>}
        {estado === "bloqueado" && <p className="text-sm">As notificações estão bloqueadas. Libere nas configurações do navegador para este site.</p>}
        {estado === "sem_suporte" && <p className="text-sm">Este navegador não recebe notificações.</p>}
        {erro && <p role="alert" className="text-sm text-sit-erro">{erro}</p>}

        <p className="text-xs text-admin-muted-foreground">O aviso toca uma vez. Economia de bateria pode atrasar.</p>
        {!fixo && (
          <Button type="button" variant="ghost" className="h-11" onClick={dispensar}>
            Agora não
          </Button>
        )}
      </div>
    </Panel>
  );
}
