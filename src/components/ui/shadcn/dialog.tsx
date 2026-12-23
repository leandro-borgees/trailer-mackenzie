"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

// Enquanto fecha, o conteúdo fica congelado no último estado: sem isso, telas que mostram
// `{item && <DialogContent>}` sumiriam antes da animação de saída.
const Congelado = React.memo(
  function Congelado({ children }: { aberto?: boolean; children: React.ReactNode }) {
    return children;
  },
  (_, proximo) => proximo.aberto === false,
);

export function Dialog({ children, ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Root>) {
  return (
    <DialogPrimitive.Root {...props}>
      <Congelado aberto={props.open}>{children}</Congelado>
    </DialogPrimitive.Root>
  );
}
export const DialogTrigger = DialogPrimitive.Trigger;

export function DialogContent({
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      {/* o portal renderiza fora do .admin-theme: cada camada leva a classe (e as variáveis --admin-*).
          Sem invólucro: o Radix só espera a animação de saída do filho direto. */}
      <DialogPrimitive.Overlay className="admin-theme mv-fundo-modal fixed inset-0 z-50 min-h-0 bg-admin-overlay" />
      <DialogPrimitive.Content
        className={cn(
          "admin-theme mv-modal fixed left-1/2 top-1/2 z-50 grid min-h-0 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 max-h-[92dvh] overflow-y-auto rounded-2xl border border-admin-border bg-admin-card p-6 text-admin-foreground shadow-lg",
          // no celular vira folha que sobe de baixo, na largura toda
          "max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]",
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close className="absolute right-2 top-2 grid size-10 place-items-center rounded-lg transition-colors hover:bg-admin-muted">
          <X className="size-4" />
          <span className="sr-only">Fechar</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-wrap items-center justify-end gap-2", className)}
      {...props}
    />
  );
}

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("pr-8 text-lg font-extrabold", className)}
    {...props}
  />
));
DialogTitle.displayName = "DialogTitle";

export const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-admin-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = "DialogDescription";
