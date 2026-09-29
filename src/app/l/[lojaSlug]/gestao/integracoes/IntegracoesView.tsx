"use client";

// Catálogo de integrações. Só as que já existem no sistema levam a uma tela;
// as demais aparecem como "Em breve" (nada é conectado de verdade ainda).
// Delivery (iFood etc): por enquanto só visual — "Minhas integrações" é
// estado local, não persiste nem liga em nada de verdade ainda.
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BellRing, Bike, BookOpen, CreditCard, FileText, Globe, MessageCircle, ShoppingBag, Store, Users, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { useToast } from "@/components/ui/toast/toast-context";

interface Integracao {
  nome: string;
  descricao: string;
  Icone: LucideIcon;
  // rota dentro da gestão; sem rota = ainda não disponível
  rota?: string;
  status: "Disponível" | "Em breve";
}

const grupos: { titulo: string; descricao: string; itens: Integracao[] }[] = [
  {
    titulo: "Pagamentos",
    descricao: "Receba os pedidos do cardápio online",
    itens: [
      { nome: "Mercado Pago", descricao: "Pix e cartão. Pix validado em produção.", Icone: CreditCard, rota: "pagamentos", status: "Disponível" },
      { nome: "PagBank", descricao: "Pix e cartão. Ainda não testado em produção.", Icone: CreditCard, rota: "pagamentos", status: "Disponível" },
    ],
  },
  {
    titulo: "Notas fiscais",
    descricao: "Emissão de nota dos pedidos",
    itens: [{ nome: "Emissor fiscal", descricao: "Cadastro fiscal pronto; a emissão será ligada ao emissor de notas.", Icone: FileText, rota: "fiscal", status: "Em breve" }],
  },
  {
    titulo: "Avisos e mensagens",
    descricao: "Comunicação com o cliente",
    itens: [
      { nome: "Notificações push", descricao: "Aviso de novidades do cardápio para quem ativou.", Icone: BellRing, status: "Disponível" },
      { nome: "WhatsApp Business", descricao: "Chatbot de atendimento e aviso de pedido pronto.", Icone: MessageCircle, rota: "whatsapp", status: "Em breve" },
    ],
  },
  {
    titulo: "Presença online",
    descricao: "Divulgue o cardápio onde o cliente já está",
    itens: [
      { nome: "Google Meu Negócio", descricao: "Botão de pedido no perfil da loja no Google.", Icone: Store, status: "Em breve" },
      { nome: "Instagram e Facebook", descricao: "Link do cardápio e pixel para anúncios.", Icone: Globe, status: "Em breve" },
    ],
  },
  {
    titulo: "Gestão",
    descricao: "Contabilidade e outros sistemas",
    itens: [{ nome: "Contabilidade e ERP", descricao: "Exportação de vendas para o seu contador ou sistema.", Icone: BookOpen, status: "Em breve" }],
  },
];

// Catálogo de apps de delivery pra solicitar — clicar só manda um "pedido de
// interesse" (nada é conectado de verdade ainda).
const catalogoDelivery: { nome: string; Icone: LucideIcon }[] = [
  { nome: "iFood", Icone: Bike },
  { nome: "Bigdim", Icone: ShoppingBag },
  { nome: "Consumer", Icone: Users },
  { nome: "Rappi", Icone: Bike },
];

interface MinhaIntegracao {
  nome: string;
  Icone: LucideIcon;
  ativo: boolean;
}

const minhasIniciais: MinhaIntegracao[] = [
  { nome: "iFood", Icone: Bike, ativo: true },
  { nome: "Bigdim", Icone: ShoppingBag, ativo: true },
  { nome: "Consumer", Icone: Users, ativo: false },
];

export function IntegracoesView({ nomeLoja }: { nomeLoja: string }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [minhas, setMinhas] = useState(minhasIniciais);

  function alternar(nome: string) {
    setMinhas((atual) => atual.map((m) => (m.nome === nome ? { ...m, ativo: !m.ativo } : m)));
  }

  function solicitar(nome: string) {
    mostrarToast(`Solicitação de integração com ${nome} enviada!`);
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Integrações" description="Conecte o cardápio a apps de delivery, pagamentos e outras plataformas." />

        <Panel>
          <PanelHeader title="Apps de delivery" description="Solicite uma integração clicando no ícone do app" />
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            {catalogoDelivery.map(({ nome, Icone }) => (
              <button
                key={nome}
                type="button"
                onClick={() => solicitar(nome)}
                className="flex flex-col items-center gap-2 rounded-lg border border-admin-border p-4 text-center transition-colors hover:border-admin-primary hover:bg-admin-muted/50"
              >
                <span className="grid size-12 place-items-center rounded-xl bg-admin-primary-soft text-admin-primary">
                  <Icone className="size-6" />
                </span>
                <span className="text-sm font-semibold text-admin-foreground">{nome}</span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Minhas integrações" description="Ative ou desative quando quiser" />
          <div className="divide-y divide-admin-border">
            {minhas.map(({ nome, Icone, ativo }) => (
              <div key={nome} className="flex items-center gap-3 px-5 py-3.5">
                <Switch checked={ativo} onCheckedChange={() => alternar(nome)} aria-label={`Ativar ${nome}`} />
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-admin-primary-soft text-admin-primary">
                  <Icone className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold text-admin-foreground">{nome}</span>
                <StatusBadge status={ativo ? "Ativo" : "Inativo"} />
              </div>
            ))}
          </div>
        </Panel>

        {grupos.map((g) => (
          <Panel key={g.titulo}>
            <PanelHeader title={g.titulo} description={g.descricao} />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {g.itens.map(({ nome, descricao, Icone, rota, status }) => (
                <div key={nome} className="flex items-start gap-4 rounded-lg border border-admin-border p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-admin-primary-soft text-admin-primary">
                    <Icone className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold">{nome}</p>
                      <StatusBadge status={status === "Disponível" ? "Ativo" : "Em breve"} />
                    </div>
                    <p className="mt-1 text-sm text-admin-muted-foreground">{descricao}</p>
                    {rota && (
                      <Button asChild variant="outline" size="sm" className="mt-3">
                        <Link href={`/l/${lojaSlug}/gestao/${rota}`}>{status === "Disponível" ? "Configurar" : "Ver"}</Link>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </AppShell>
  );
}
