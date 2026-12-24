import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const chipVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full font-sans font-medium select-none tracking-normal transition-colors shrink-0",
  {
    variants: {
      variant: {
        // Neutral: warm hairline border with secondary ink
        neutral:
          "border border-border text-surface-secondary bg-card/60",
        // Verified / success: verified green
        verified:
          "border border-verified/60 text-verified bg-verified/10",
        // Brass/saffron outline: warm highlight with deep midnight contrast
        "brass-outline":
          "border border-saffron text-foreground bg-saffron/15",
        // Saffron solid: marigold accent pill with deep midnight ink (9.5:1)
        saffron:
          "bg-saffron text-midnight border border-saffron",
        // Rose accent pill with warm ivory ink (7.2:1)
        rose:
          "bg-rose text-ivory border border-rose",
        // Warning state (WCAG AA compliant amber text on light)
        warning:
          "border border-warning/50 text-warning bg-saffron/15",
        // Alert: for errors and rejected states
        alert:
          "border border-alert/60 text-alert bg-alert/10",
        // Solid verified chip (used in badges)
        "verified-solid":
          "bg-verified text-ivory",
      },
      size: {
        sm: "px-2.5 py-0.5 text-xs leading-[16px]",
        md: "px-3 py-1 text-xs leading-[18px]",
      },
    },
    defaultVariants: {
      variant: "neutral",
      size: "md",
    },
  }
);

export interface ChipProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof chipVariants> {
  dot?: boolean;
}

function Chip({
  className,
  variant = "neutral",
  size = "md",
  dot = false,
  children,
  ...props
}: ChipProps) {
  const dotColorClass = {
    neutral: "bg-surface-secondary",
    verified: "bg-verified",
    "brass-outline": "bg-saffron",
    saffron: "bg-midnight",
    rose: "bg-ivory",
    warning: "bg-warning",
    alert: "bg-alert",
    "verified-solid": "bg-ivory",
  }[variant || "neutral"];

  return (
    <span className={cn(chipVariants({ variant, size, className }))} {...props}>
      {dot && (
        <span
          className={cn("size-1.5 rounded-full shrink-0", dotColorClass)}
          aria-hidden="true"
        />
      )}
      <span>{children}</span>
    </span>
  );
}

export { Chip, chipVariants };
