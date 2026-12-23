import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[2px] px-5 text-base font-semibold whitespace-nowrap cursor-pointer transition-colors disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#d3d8d6] disabled:text-[#4c575c]",
  {
    variants: {
      variant: {
        default: "bg-amarillo text-carbon hover:bg-[#ffc91f]",
        outline: "border-[1.5px] border-carbon bg-cal hover:bg-cielo aria-pressed:bg-carbon aria-pressed:text-cal",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Button({
  className,
  variant,
  asChild = false,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonVariants({ variant }), className)} {...props} />;
}
