import { AuthShell } from "@/components/ui/AuthShell";
import { BotaoVoltar } from "@/components/ui/BotaoVoltar";

export default function NotFound() {
  return (
    <AuthShell>
      <p className="w-fit rounded-md bg-sit-concluido-suave px-2 py-0.5 text-sm font-extrabold text-sit-concluido">Erro 404</p>
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Página não encontrada</h1>
      <p className="mt-2 text-admin-muted-foreground">Esse endereço não existe ou não está mais disponível.</p>
      {/* "/" abre uma loja específica: o 404 nunca manda pra lá */}
      <BotaoVoltar />
    </AuthShell>
  );
}
