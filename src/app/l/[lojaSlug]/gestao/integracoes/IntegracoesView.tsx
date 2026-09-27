"use client";

// Catálogo de integrações. Só as que já existem no sistema levam a uma tela;
// as demais aparecem como "Em breve" (nada é conectado de verdade ainda).
import Link from "next/link";
import { useParams } from "next/navigation";
import { BellRing, Bike, BookOpen, CreditCard, FileText, Globe, MessageCircle, Store, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";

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
    titulo: "Plataformas de delivery",
    descricao: "Receber pedidos de outros apps no mesmo painel",
    itens: [
      { nome: "iFood", descricao: "Pedidos do iFood direto na fila de Pedidos Novos.", Icone: Bike, status: "Em breve" },
      { nome: "Rappi", descricao: "Pedidos do Rappi direto na fila de Pedidos Novos.", Icone: Bike, status: "Em breve" },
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

export function IntegracoesView({ nomeLoja }: { nomeLoja: string }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Integrações" description="Conecte o cardápio a pagamentos, notas fiscais e outras plataformas." />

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
