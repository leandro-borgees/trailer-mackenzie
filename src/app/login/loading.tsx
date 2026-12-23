import { AuthShell } from "@/components/ui/AuthShell";

export default function Loading() {
  return (
    <AuthShell>
      <div role="status" aria-label="Carregando" className="space-y-4 motion-safe:animate-pulse">
        <div className="h-8 w-2/3 rounded-lg bg-coluna" />
        <div className="h-12 rounded-lg bg-coluna" />
        <div className="h-12 rounded-lg bg-coluna" />
        <div className="h-12 rounded-lg bg-coluna" />
      </div>
    </AuthShell>
  );
}
