import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

/**
 * Button — shadcn-flavoured primitive with one brand-specific variant.
 * ───────────────────────────────────────────────────────────────────────────
 * Variants:
 *   • default / outline — the product's one button look (2026-10-01): the
 *     "Generate All" outline pill, same as `.btn-std` in globals.css and
 *     <PrimaryButton>. Keep these three in step.
 *   • destructive / secondary / ghost / link
 *       — stock shadcn variants, unchanged shape, our brand-orange `primary`
 *         flows through via globals.css @theme tokens.
 *   • premium
 *       — pill-shape, transparent fill with a 1px brand-orange border at
 *         32% opacity, brand-orange text. Hover lifts to 12% brand bg +
 *         55% border opacity. This is the EXACT visual language of the
 *         "Generate All" button inside projects (NovaButton outline).
 *         Use anywhere we want the dashboard's premium transparent CTA
 *         feel WITHOUT pulling in the legacy NovaButton inline-style
 *         system. Keeps NovaButton-using surfaces visually identical.
 *
 * Sizes:
 *   • default (h-10) / sm (h-9) / lg (h-11) / icon (square h-10)
 *
 * The `asChild` escape hatch lets a single child component (Next Link,
 * native <a>, etc.) inherit the button styling — standard shadcn pattern.
 */

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "rounded-full bg-transparent border border-[rgba(255,122,0,0.32)] text-[#FF7A00] font-semibold tracking-tight hover:bg-[rgba(255,122,0,0.12)] hover:border-[rgba(255,122,0,0.55)] active:bg-[rgba(255,122,0,0.20)] transition-all duration-200",
        solid: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "rounded-full bg-transparent border border-red-500/40 text-red-500 font-semibold hover:bg-red-500/10 hover:border-red-500/70 transition-all duration-200",
        outline:
          "rounded-full bg-transparent border border-[rgba(255,122,0,0.32)] text-[#FF7A00] font-semibold tracking-tight hover:bg-[rgba(255,122,0,0.12)] hover:border-[rgba(255,122,0,0.55)] active:bg-[rgba(255,122,0,0.20)] transition-all duration-200",
        secondary: "border border-border bg-muted/60 text-foreground hover:bg-muted hover:text-foreground",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        // Premium transparent pill — matches NovaButton outline / Generate All.
        // Hardcoded brand-orange RGBs (#FF7A00 = 255,122,0) because tailwind
        // arbitrary `bg-primary/12` rounds inconsistently across browsers
        // and these exact opacities (.32 / .55 / .12) are the established
        // dashboard look the user wants preserved.
        premium:
          "rounded-full bg-transparent border border-[rgba(255,122,0,0.32)] text-[#FF7A00] font-semibold tracking-tight hover:bg-[rgba(255,122,0,0.12)] hover:border-[rgba(255,122,0,0.55)] active:bg-[rgba(255,122,0,0.20)] transition-[background-color,border-color,color,transform] duration-200",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "outline",
      size: "default",
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  },
)
Button.displayName = "Button"

export { Button, buttonVariants }
