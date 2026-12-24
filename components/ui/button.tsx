import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[4px] font-sans font-medium transition-all duration-200 select-none cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron",
  {
    variants: {
      variant: {
        // Primary: deep midnight on light, warm ivory on dark
        primary:
          "bg-midnight text-ivory [data-surface='dark']_&:bg-ivory [data-surface='dark']_&:text-midnight hover:opacity-92 active:opacity-100",
        // Default alias for primary
        default:
          "bg-primary text-primary-foreground hover:opacity-92 active:opacity-100",
        // Signature marigold/saffron CTA (9.5:1 contrast with deep midnight ink)
        saffron:
          "bg-saffron text-midnight font-semibold hover:bg-saffron/90 active:bg-saffron",
        // Warm rose-crimson cinematic gradient CTA (>=6.5:1 contrast with ivory text)
        gradient:
          "bg-brand-cta text-ivory font-semibold hover:opacity-92 active:opacity-100",
        // Gold-outlined CTA for dark cinematic sections
        "gold-outline":
          "border border-saffron bg-transparent text-ivory hover:bg-saffron hover:text-midnight active:bg-saffron/90",
        // Secondary: 1px warm sandstone outline
        secondary:
          "border border-border bg-card/80 text-foreground hover:bg-blush/70 hover:border-saffron/70 active:bg-blush",
        // Outline alias for secondary
        outline:
          "border border-border bg-card/80 text-foreground hover:bg-blush/70 hover:border-saffron/70 active:bg-blush",
        // Quiet text: no border, warm blush hover
        quiet:
          "bg-transparent text-foreground hover:bg-blush/60 active:bg-blush",
        ghost:
          "bg-transparent text-foreground hover:bg-blush/60 active:bg-blush",
        // Alert/destructive
        destructive:
          "bg-alert text-ivory hover:opacity-90 active:opacity-100",
        link:
          "text-foreground underline-offset-4 hover:underline p-0 h-auto",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-6 text-base",
        default: "h-10 px-4 text-sm",
        icon: "size-10",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading = false, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {loading && (
          <Loader2
            className="size-4 animate-spin shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
