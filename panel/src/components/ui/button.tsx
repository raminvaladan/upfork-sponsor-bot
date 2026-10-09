import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Spinner } from "./spinner";

const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap select-none",
    "transition-[background-color,color,box-shadow,transform,border-color] duration-150 ease-out",
    "focus-ring disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        // The black button; it turns white in dark mode on its own.
        primary:
          "bg-foreground text-background shadow-press hover:-translate-y-px hover:shadow-soft active:translate-y-0 active:shadow-press",
        secondary:
          "border border-border-strong bg-card text-foreground shadow-[0_1px_1px_rgb(0_0_0/0.03)] hover:-translate-y-px hover:bg-muted hover:shadow-soft active:translate-y-0",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
        blue: "bg-blue text-white shadow-press hover:-translate-y-px hover:bg-blue-hover hover:shadow-soft active:translate-y-0",
        danger:
          "bg-rose text-white shadow-press hover:-translate-y-px hover:shadow-soft active:translate-y-0",
        "danger-ghost": "text-rose-text hover:bg-rose-soft",
        link: "h-auto rounded-sm px-0 text-blue-text underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-[13px]",
        md: "h-9 px-4 text-sm",
        lg: "h-11 px-6 text-[15px]",
        icon: "size-9",
        "icon-sm": "size-8",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot.Root className={cn(buttonVariants({ variant, size }), className)} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner className="size-4" />
        </span>
      )}
      <span className={cn("inline-flex items-center gap-2", loading && "invisible")}>{children}</span>
    </button>
  );
}

export { buttonVariants };
