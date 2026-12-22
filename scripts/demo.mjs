// Servidor de demonstração: o app sem Supabase nem segredo nenhum, com dados
// fictícios (src/lib/mock). Não edita .env.local. Ver docs/redesign/ambiente-demo.md.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";

// Toda variável dos arquivos .env* vira "" no processo: o Next não sobrescreve
// variável já definida, então nada do .env.local entra.
const env = { ...process.env };
for (const arquivo of readdirSync(".").filter((n) => n.startsWith(".env"))) {
  if (!existsSync(arquivo)) continue;
  for (const linha of readFileSync(arquivo, "utf8").split(/\r?\n/)) {
    const nome = linha.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/)?.[1];
    if (nome) env[nome] = "";
  }
}
for (const nome of Object.keys(env)) {
  if (/^(NEXT_PUBLIC_|SUPABASE_|IFOOD_|FOOD99_|MERCADOPAGO_|WHATSAPP_|OPENAI_|VAPID_|META_|CRON_|ALERTA_|ASSISTENTE_)/.test(nome)) env[nome] = "";
}
for (const nome of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) env[nome] = "";
env.MV_DEMO = "1";
env.NEXT_PUBLIC_LOJA_PADRAO_SLUG = "loja-teste";

const porta = process.env.MV_DEMO_PORTA || "3100";
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", porta, "-H", "127.0.0.1"], { env, stdio: "inherit" }).on("exit", (c) => process.exit(c ?? 0));
