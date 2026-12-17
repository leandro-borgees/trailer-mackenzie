import Link from "next/link";

/** Abas da tela de Finanças: ficam na URL (?aba=). */
export function AbasFinancas({ lojaSlug, ativa }: { lojaSlug: string; ativa: "resumo" | "conciliacao" }) {
  const item = (aba: "resumo" | "conciliacao", rotulo: string) => (
    <Link
      href={`/l/${lojaSlug}/gestao/financas${aba === "resumo" ? "" : "?aba=conciliacao"}`}
      className={`rounded-md px-3 py-1.5 text-sm font-semibold ${ativa === aba ? "bg-admin-primary text-admin-primary-foreground" : "bg-admin-muted text-admin-foreground"}`}
    >
      {rotulo}
    </Link>
  );
  return <div className="flex gap-2">{item("resumo", "Resumo por canal")}{item("conciliacao", "Conciliação")}</div>;
}
