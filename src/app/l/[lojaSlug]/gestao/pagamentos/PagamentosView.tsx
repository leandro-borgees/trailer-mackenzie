"use client";

import { useState } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { AdminNav } from "@/components/ui/AdminNav";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { atualizarConfiguracaoPagamentoSupabase } from "@/lib/data/pagamentos-admin";
import { cn } from "@/lib/cn";
import type { GatewayPagamento } from "@/lib/pagamento/tipos";

const gateways: { id: GatewayPagamento; label: string }[] = [
  { id: "pagbank", label: "PagBank" },
  { id: "mercado_pago", label: "Mercado Pago" },
];

interface PagamentosViewProps {
  lojaId: string;
  nomeLoja: string;
  indisponivel?: boolean;
  gatewayAtivoInicial?: GatewayPagamento;
  mercadoPagoPublicKeyInicial?: string;
  pagbankAmbienteInicial?: "sandbox" | "producao";
  pagbankTokenMascarado?: string | null;
  mercadoPagoAccessTokenMascarado?: string | null;
  mercadoPagoWebhookSecretMascarado?: string | null;
}

export function PagamentosView({
  lojaId,
  nomeLoja,
  indisponivel,
  gatewayAtivoInicial = "pagbank",
  mercadoPagoPublicKeyInicial = "",
  pagbankAmbienteInicial = "sandbox",
  pagbankTokenMascarado = null,
  mercadoPagoAccessTokenMascarado = null,
  mercadoPagoWebhookSecretMascarado = null,
}: PagamentosViewProps) {
  const [gatewayAtivo, setGatewayAtivo] = useState<GatewayPagamento>(gatewayAtivoInicial);
  const [pagbankToken, setPagbankToken] = useState("");
  const [pagbankAmbiente, setPagbankAmbiente] = useState<"sandbox" | "producao">(pagbankAmbienteInicial);
  const [mercadoPagoAccessToken, setMercadoPagoAccessToken] = useState("");
  const [mercadoPagoPublicKey, setMercadoPagoPublicKey] = useState(mercadoPagoPublicKeyInicial);
  const [mercadoPagoWebhookSecret, setMercadoPagoWebhookSecret] = useState("");

  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  async function salvar() {
    setSalvando(true);
    setMensagem(null);
    try {
      await atualizarConfiguracaoPagamentoSupabase(lojaId, {
        gatewayAtivo,
        mercadoPagoPublicKey,
        pagbankAmbiente,
        pagbankToken: pagbankToken || undefined,
        mercadoPagoAccessToken: mercadoPagoAccessToken || undefined,
        mercadoPagoWebhookSecret: mercadoPagoWebhookSecret || undefined,
      });
      setPagbankToken("");
      setMercadoPagoAccessToken("");
      setMercadoPagoWebhookSecret("");
      setMensagem({ tipo: "sucesso", texto: "Configuração salva!" });
    } catch (e) {
      console.error(e);
      setMensagem({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (indisponivel) {
    return (
      <PhoneShell>
        <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
          <p className="text-[0.9rem] text-ink-soft">
            Configuração de pagamentos disponível só com o backend conectado.
          </p>
        </div>
        <AdminNav />
      </PhoneShell>
    );
  }

  return (
    <PhoneShell>
      <div className="pb-28">
        <div className="flex items-start justify-between px-5 pt-5.5 pb-1.5">
          <div>
            <h1 className="font-display text-2xl font-bold">Pagamentos</h1>
            <p className="mt-0.5 text-sm text-ink-soft">{nomeLoja}</p>
          </div>
          <AdminLogoutButton />
        </div>

        <div className="mx-5 mt-5">
          <span className="mb-2.5 block text-[0.8rem] font-bold tracking-wide text-ink-soft uppercase">
            Gateway ativo
          </span>
          <div className="flex gap-1.5 rounded-2xl bg-[#F1E9DF] p-1.5">
            {gateways.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGatewayAtivo(g.id)}
                className={cn(
                  "flex-1 rounded-xl py-3 text-[0.85rem] font-extrabold transition-all",
                  gatewayAtivo === g.id
                    ? "cartao-suave bg-white text-dark"
                    : "text-ink-soft",
                )}
              >
                {g.label}
              </button>
            ))}
          </div>
          <p className="mt-2.5 text-[0.76rem] text-ink-soft">É esse gateway que processa os pedidos dos clientes agora.</p>
        </div>

        {gatewayAtivo === "pagbank" ? (
          <div className="cartao-suave mx-5 mt-6 rounded-2xl p-4.5">
            <h2 className="mb-4 font-display text-[1.05rem] font-bold">Configuração do PagBank</h2>

            <label htmlFor="pagbankToken" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
              Token de API
            </label>
            <input
              id="pagbankToken"
              type="password"
              placeholder={pagbankTokenMascarado ? `Salvo: ${pagbankTokenMascarado}` : "Cole o token aqui"}
              value={pagbankToken}
              onChange={(e) => setPagbankToken(e.target.value)}
              className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.9rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
            />
            <p className="mt-1.5 text-[0.74rem] text-ink-soft">Deixe em branco pra manter o token já salvo.</p>

            <label htmlFor="pagbankAmbiente" className="mt-4 mb-1.5 block text-[0.82rem] font-bold text-dark">
              Ambiente
            </label>
            <select
              id="pagbankAmbiente"
              value={pagbankAmbiente}
              onChange={(e) => setPagbankAmbiente(e.target.value as "sandbox" | "producao")}
              className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.9rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
            >
              <option value="sandbox">Sandbox (testes, sem dinheiro real)</option>
              <option value="producao">Produção (dinheiro real)</option>
            </select>
          </div>
        ) : (
          <div className="cartao-suave mx-5 mt-6 rounded-2xl p-4.5">
            <h2 className="mb-4 font-display text-[1.05rem] font-bold">Configuração do Mercado Pago</h2>

            <label htmlFor="mpToken" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
              Access Token
            </label>
            <input
              id="mpToken"
              type="password"
              placeholder={mercadoPagoAccessTokenMascarado ? `Salvo: ${mercadoPagoAccessTokenMascarado}` : "Cole o access token aqui"}
              value={mercadoPagoAccessToken}
              onChange={(e) => setMercadoPagoAccessToken(e.target.value)}
              className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.9rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
            />
            <p className="mt-1.5 text-[0.74rem] text-ink-soft">Deixe em branco pra manter o token já salvo.</p>

            <label htmlFor="mpPublicKey" className="mt-4 mb-1.5 block text-[0.82rem] font-bold text-dark">
              Public Key
            </label>
            <input
              id="mpPublicKey"
              type="text"
              placeholder="Cole a public key aqui"
              value={mercadoPagoPublicKey}
              onChange={(e) => setMercadoPagoPublicKey(e.target.value)}
              className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.9rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
            />

            <label htmlFor="mpWebhookSecret" className="mt-4 mb-1.5 block text-[0.82rem] font-bold text-dark">
              Webhook Secret
            </label>
            <input
              id="mpWebhookSecret"
              type="password"
              placeholder={mercadoPagoWebhookSecretMascarado ? `Salvo: ${mercadoPagoWebhookSecretMascarado}` : "Cole a chave secreta do webhook aqui"}
              value={mercadoPagoWebhookSecret}
              onChange={(e) => setMercadoPagoWebhookSecret(e.target.value)}
              className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.9rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
            />
            <p className="mt-1.5 text-[0.74rem] text-ink-soft">Deixe em branco pra manter a chave já salva.</p>
          </div>
        )}

        {mensagem && (
          <p className={cn("mx-5 mt-4 text-center text-[0.82rem] font-bold", mensagem.tipo === "sucesso" ? "text-green" : "text-red")}>
            {mensagem.texto}
          </p>
        )}

        <button
          type="button"
          onClick={salvar}
          disabled={salvando}
          className="mx-5 mt-5 block w-[calc(100%-2.5rem)] rounded-full bg-orange py-3.5 text-center text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_rgba(242,129,30,.3)] transition-opacity disabled:opacity-60"
        >
          {salvando ? "Salvando..." : "Salvar"}
        </button>
      </div>
      <AdminNav />
    </PhoneShell>
  );
}
