import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/** Status words. Every tone maps to one meaning across the product (see the design system's Badge guidelines). */
const badgeVariants = cva(
  "inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-sm px-2 text-xs font-semibold",
  {
    variants: {
      variant: {
        default: "bg-accent text-accent-foreground",
        secondary: "bg-muted text-foreground",
        outline: "border border-border text-foreground",
        destructive: "bg-danger-soft text-destructive",
        solidDanger: "bg-destructive text-destructive-foreground",
        success: "bg-success-soft text-success",
        warning: "bg-warning-soft text-warning",
        gold: "bg-gold-soft text-gold-ink",
      },
    },
    defaultVariants: { variant: "default" },
  },
)

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
