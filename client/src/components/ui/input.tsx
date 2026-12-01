import * as React from "react"
import { cn } from "@/lib/utils"

/** Shared field look: 1px border, quiet focus (border + soft ring), 36px desktop / 44px touch. */
export const fieldClasses =
  "w-full rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20 aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/15 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70"

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, ...props }, ref) => (
  <input type={type} ref={ref} className={cn(fieldClasses, "h-9 py-1.5 pointer-coarse:h-11 file:border-0 file:bg-transparent file:text-sm file:font-medium", className)} {...props} />
))
Input.displayName = "Input"

export { Input }
