import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "relative w-full rounded-xl border px-4 py-3 text-sm [&_h5]:mb-1 [&_h5]:font-medium",
  {
    variants: {
      variant: {
        default: "border-white/[0.08] bg-zinc-900/60 text-zinc-200",
        success: "border-emerald-500/20 bg-emerald-500/10 text-emerald-200",
        warning: "border-amber-500/20 bg-amber-500/10 text-amber-200",
        destructive: "border-rose-500/20 bg-rose-500/10 text-rose-200",
        info: "border-sky-500/20 bg-sky-500/10 text-sky-200",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export function Alert({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h5 className={cn("text-sm tracking-tight", className)} {...props} />;
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm opacity-90", className)} {...props} />;
}
