"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { WarningCircle, Info, X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { AnimatedCheck, TwoDotsLoader } from "./primitives/BrandMotifs";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info" | "loading";
  title?: string;
  message: string;
  duration?: number;
  undoLabel?: string;
  onUndo?: () => void;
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
  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 start-5 z-[9999] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-2 sm:px-0"
      dir={isAr ? "rtl" : "ltr"}
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isSuccess = toast.type === "success";
          const isError = toast.type === "error";
          const isLoading = toast.type === "loading";

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                "pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 rounded-[var(--radius-md)] border bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-pop)]",
                isSuccess
                  ? "border-[var(--positive)]"
                  : isError
                  ? "border-[var(--negative)]"
                  : "border-[var(--border-strong)]"
              )}
            >
              <div className="shrink-0 mt-0.5">
                {isSuccess && <AnimatedCheck size={17} className="text-[var(--positive)]" />}
                {isError && <WarningCircle size={17} weight="duotone" className="text-[var(--negative)]" />}
                {isLoading && <TwoDotsLoader size={5} className="text-[var(--brand)] mt-1" />}
                {!isSuccess && !isError && !isLoading && (
                  <Info size={17} weight="duotone" className="text-[var(--brand)]" />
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

              {toast.onUndo && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onUndo?.();
                    onDismiss(toast.id);
                  }}
                  className="shrink-0 px-2 py-1 rounded-[var(--radius-sm)] text-[12px] font-semibold text-[var(--brand)] hover:bg-[var(--brand-subtle)] transition-colors duration-[120ms] cursor-pointer"
                >
                  {toast.undoLabel || (isAr ? "تراجع" : "Undo")}
                </button>
              )}

              {!isLoading && (
                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  className="shrink-0 h-6 w-6 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
                  aria-label="Close notification"
                >
                  <X size={14} weight="regular" />
                </button>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
