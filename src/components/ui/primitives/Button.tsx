"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { CircleNotch } from "@phosphor-icons/react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border border-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] hover:border-[var(--btn-primary-hover)] active:bg-[var(--btn-primary-active)]",
  secondary:
    "bg-[var(--bg-surface)] text-[var(--fg-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] active:bg-[var(--bg-active)]",
  ghost:
    "bg-transparent text-[var(--fg-secondary)] border border-transparent hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]",
  danger:
    "bg-[var(--semantic-danger)] text-white border border-[var(--semantic-danger)] hover:opacity-90",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-7 px-2.5 text-[12px] gap-1.5",
  md: "h-8 px-3 text-[13px] gap-1.5",
  icon: "h-7 w-7 p-0 justify-center",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "secondary",
      size = "md",
      loading = false,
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
          "inline-flex items-center justify-center font-medium rounded-[var(--radius-sm)] transition-colors duration-[120ms] cursor-pointer select-none whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        {loading && <CircleNotch size={14} weight="regular" className="animate-spin shrink-0" />}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
