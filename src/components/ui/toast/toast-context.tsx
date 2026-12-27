"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { IconCheck } from "@/components/icons";
import { cn } from "@/lib/cn";

interface ToastAtivo {
  id: number;
  texto: string;
  tipo: "sucesso" | "erro";
  saindo?: boolean;
}

interface ToastContextValue {
  mostrarToast: (texto: string, tipo?: "sucesso" | "erro") => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DURACAO_MS = 2800;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastAtivo | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const mostrarToast = useCallback((texto: string, tipo: "sucesso" | "erro" = "sucesso") => {
    clearTimeout(timeoutRef.current);
    setToast({ id: Date.now(), texto, tipo });
    timeoutRef.current = setTimeout(() => {
      setToast((t) => t && { ...t, saindo: true });
      timeoutRef.current = setTimeout(() => setToast(null), 220);
    }, DURACAO_MS);
  }, []);

  return (
    <ToastContext.Provider value={{ mostrarToast }}>
      {children}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          data-saindo={toast.saindo || undefined}
          className="mv-aviso fixed inset-x-0 top-[calc(16px+env(safe-area-inset-top))] z-50 mx-auto flex max-w-[430px] justify-center px-5"
        >
          <div
            className={cn(
              "flex items-center gap-2.5 rounded-2xl px-4 py-3 text-[0.86rem] font-bold text-white shadow-[0_10px_26px_-8px_rgba(0,0,0,.35)]",
              toast.tipo === "sucesso" ? "bg-dark" : "bg-red",
            )}
          >
            {toast.tipo === "sucesso" && (
              <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-green">
                <IconCheck className="h-3 w-3" />
              </span>
            )}
            {toast.texto}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast precisa estar dentro de <ToastProvider>");
  return ctx;
}
