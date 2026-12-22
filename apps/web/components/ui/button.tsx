import type { ComponentProps } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
const buttonVariants = cva(
  "focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50",
  {
    variants: {
      variant: {
        editor: "",
        ghost: "hover:bg-slate-100",
        default: "bg-indigo-600 text-white",
      },
      size: { editor: "", icon: "size-9", default: "h-9 px-3" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  asChild,
  variant,
  size,
  className,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}
