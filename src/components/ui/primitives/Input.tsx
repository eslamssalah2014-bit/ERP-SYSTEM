"use client";

import React from "react";
import { cn } from "@/lib/utils";

export function FieldLabel({
  children,
  required,
  htmlFor,
  className,
}: {
  children: React.ReactNode;
  required?: boolean;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        "block text-[12px] font-medium text-[var(--text-secondary)] mb-1",
        className
      )}
    >
      {children}
      {required && (
        <span className="text-[var(--negative)] ms-0.5" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  numeric?: boolean;
  compact?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, numeric, compact, ...props }, ref) => {
    return (
      <input
        ref={ref}
        dir={numeric ? "ltr" : props.dir}
        className={cn(
          "w-full bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] placeholder:text-[var(--text-muted)] transition-colors duration-[120ms] focus:outline-none focus:border-[var(--brand)] disabled:opacity-60 disabled:bg-[var(--bg-subtle)]",
          compact ? "h-7 px-2 text-[13px]" : "h-8 px-2.5 text-[13px]",
          numeric && "font-mono tabular-nums text-end",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  compact?: boolean;
  numeric?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, compact, numeric, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          "w-full bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] transition-colors duration-[120ms] focus:outline-none focus:border-[var(--brand)] disabled:opacity-60 disabled:bg-[var(--bg-subtle)] cursor-pointer",
          compact ? "h-7 px-2 text-[13px]" : "h-8 px-2.5 text-[13px]",
          numeric && "font-mono tabular-nums",
          className
        )}
        {...props}
      >
        {children}
      </select>
    );
  }
);
Select.displayName = "Select";
