"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { TwoDotsLoader, AnimatedCheck } from "./BrandMotifs";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  saved?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--brand)] text-[var(--brand-on)] border border-[var(--brand)] hover:bg-[var(--brand-hover)] hover:border-[var(--brand-hover)]",
  secondary:
    "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]",
  ghost:
    "bg-transparent text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
  danger:
    "bg-[var(--negative)] text-[var(--brand-on)] border border-[var(--negative)] hover:opacity-90",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-7.5 px-2.5 text-[12px] gap-1.5",
  md: "h-8.5 px-3.5 text-[13px] gap-1.5",
  icon: "h-8 w-8 p-0 justify-center",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "secondary",
      size = "md",
      loading = false,
      saved = false,
      disabled,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center font-medium rounded-[var(--radius-md)] transition-[background-color,border-color,color,transform,opacity] duration-[150ms] ease-out active:scale-[0.98] cursor-pointer select-none whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        {loading ? (
          <TwoDotsLoader size={5} />
        ) : saved ? (
          <AnimatedCheck size={15} />
        ) : null}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
