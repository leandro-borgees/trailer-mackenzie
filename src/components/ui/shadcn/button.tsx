import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-bold transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-admin-ring",
  {
    variants: {
      variant: {
        default: "bg-admin-primary text-admin-primary-foreground hover:bg-admin-primary-hover",
        outline: "border border-admin-input/50 bg-admin-card text-admin-foreground hover:bg-admin-muted",
        ghost: "text-admin-foreground hover:bg-admin-muted",
        destructive: "bg-admin-destructive text-admin-destructive-foreground hover:opacity-90",
      },
      size: {
        default: "h-10 px-4 py-2 max-sm:h-11",
        sm: "h-9 rounded-lg px-3 text-xs",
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
