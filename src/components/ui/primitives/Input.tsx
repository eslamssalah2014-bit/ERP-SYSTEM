"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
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
        "block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5",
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

/**
 * Inline validation message that slides down smoothly (160ms ease-out).
 */
export function FieldError({
  message,
  className,
}: {
  message?: string | null;
  className?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.p
          role="alert"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className={cn("text-[12px] text-[var(--negative)] mt-1", className)}
        >
          {message}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  numeric?: boolean;
  compact?: boolean;
  error?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, numeric, compact, error, ...props }, ref) => {
    return (
      <input
        ref={ref}
        dir={numeric ? "ltr" : props.dir}
        aria-invalid={error || undefined}
        className={cn(
          "w-full bg-[var(--bg-surface)] text-[var(--text-primary)] border rounded-[var(--radius-md)] placeholder:text-[var(--text-muted)] transition-[border-color,box-shadow,background-color] duration-[150ms] focus:outline-none focus:border-[var(--brand)] focus:shadow-[var(--focus-ring)] disabled:opacity-60 disabled:bg-[var(--bg-subtle)]",
          error ? "border-[var(--negative)]" : "border-[var(--border-strong)]",
          compact ? "h-7.5 px-2 text-[13px]" : "h-8.5 px-3 text-[13px]",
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
  error?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, compact, numeric, error, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        aria-invalid={error || undefined}
        className={cn(
          "w-full bg-[var(--bg-surface)] text-[var(--text-primary)] border rounded-[var(--radius-md)] transition-[border-color,box-shadow,background-color] duration-[150ms] focus:outline-none focus:border-[var(--brand)] focus:shadow-[var(--focus-ring)] disabled:opacity-60 disabled:bg-[var(--bg-subtle)] cursor-pointer",
          error ? "border-[var(--negative)]" : "border-[var(--border-strong)]",
          compact ? "h-7.5 px-2 text-[13px]" : "h-8.5 px-2.5 text-[13px]",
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
