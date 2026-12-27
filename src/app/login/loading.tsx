import { AuthShell } from "@/components/ui/AuthShell";

export default function Loading() {
  return (
    <AuthShell>
      <div role="status" aria-label="Carregando" className="space-y-4">
        <div className="mv-brilho h-8 w-2/3 rounded-lg" />
        <div className="mv-brilho h-12 rounded-lg" />
        <div className="mv-brilho h-12 rounded-lg" />
        <div className="mv-brilho h-12 rounded-lg" />
      </div>
    </AuthShell>
  );
}
