import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-(family-name:--font-marca) text-sm font-semibold transition-[color,background-color,border-color,filter,scale] duration-150 active:scale-[0.98] motion-reduce:transition-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-admin-ring focus-visible:ring-offset-2",
  {
    variants: {
      variant: {
        // primário mostarda com texto café. Um por tela.
        default: "bg-mv-primario text-botao-texto hover:bg-botao-hover hover:bg-none",
        outline: "border border-admin-input/50 bg-admin-card text-admin-foreground hover:bg-admin-muted",
        ghost: "text-admin-foreground hover:bg-admin-muted",
        destructive: "bg-admin-destructive text-admin-destructive-foreground hover:brightness-90",
        // ações do pedido: a cor é a função (não trocar)
        aceitar: "bg-(--mv-aceitar) bg-(image:--mv-grad-aceitar) text-navy hover:brightness-90",
        recusar: "border border-(--mv-recusar-borda) bg-white text-(--mv-recusar) hover:bg-sit-erro-suave",
        pronto: "border border-(--mv-entregar-borda) bg-(--mv-pronto) text-(--mv-pronto-texto) hover:bg-(--mv-pronto-hover)",
        despachar: "bg-(--mv-despachar) text-botao-texto hover:bg-(--mv-despachar-hover)",
        entregar: "border border-(--mv-entregar-borda) bg-white text-(--mv-entregar-texto) hover:bg-acao-suave",
        concluir: "border border-(--mv-entregar-borda) bg-white text-(--mv-entregar-texto) hover:bg-acao-suave",
      },
      size: {
        default: "h-10 px-4 py-2 max-sm:h-11",
        sm: "h-9 px-3.5 text-xs",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";
