"use client";

import React from "react";
import { CheckCircle, WarningCircle, Info, CircleNotch, X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info" | "loading";
  title?: string;
  message: string;
  duration?: number;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  isAr?: boolean;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
  isAr = true,
}) => {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 end-5 z-[9999] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-2 sm:px-0"
      dir={isAr ? "rtl" : "ltr"}
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === "success";
        const isError = toast.type === "error";
        const isLoading = toast.type === "loading";

        return (
          <div
            key={toast.id}
            className={cn(
              "pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 rounded-[var(--radius-lg)] border bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-pop)]",
              isSuccess
                ? "border-[var(--positive)]"
                : isError
                ? "border-[var(--negative)]"
                : "border-[var(--border-strong)]"
            )}
          >
            <div className="shrink-0 mt-0.5">
              {isSuccess && <CheckCircle size={18} weight="regular" className="text-[var(--positive)]" />}
              {isError && <WarningCircle size={18} weight="regular" className="text-[var(--negative)]" />}
              {isLoading && (
                <CircleNotch size={18} weight="regular" className="text-[var(--brand)] animate-spin" />
              )}
              {!isSuccess && !isError && !isLoading && (
                <Info size={18} weight="regular" className="text-[var(--brand)]" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              {toast.title && (
                <h4 className="text-[13px] font-semibold text-[var(--text-primary)] mb-0.5">
                  {toast.title}
                </h4>
              )}
              <p className="text-[13px] text-[var(--text-secondary)] leading-snug break-words">
                {toast.message}
              </p>
            </div>

            {!isLoading && (
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="shrink-0 h-6 w-6 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Close notification"
              >
                <X size={14} weight="regular" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
