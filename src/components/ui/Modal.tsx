"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "@phosphor-icons/react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  unsaved?: boolean;
  children: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl" | "5xl" | "6xl" | "7xl";
  size?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl" | "5xl" | "6xl" | "7xl";
}

export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  unsaved = false,
  children,
  maxWidth,
  size,
}: ModalProps) {
  const finalSize = size || maxWidth || "lg";
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!isOpen) setConfirmDiscard(false);
  }, [isOpen]);

  const requestClose = () => {
    if (unsaved && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  });

  const maxWidthClass = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    "2xl": "max-w-2xl",
    "3xl": "max-w-3xl",
    "4xl": "max-w-4xl",
    "5xl": "max-w-5xl",
    "6xl": "max-w-6xl",
    "7xl": "max-w-7xl",
  }[finalSize];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.4, 0, 0.2, 1] }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--bg-overlay)]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) requestClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={`bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[var(--radius-modal)] w-full ${maxWidthClass} shadow-[var(--shadow-pop)] overflow-hidden flex flex-col max-h-[92vh]`}
          >
            <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-4 bg-[var(--bg-surface)]">
              <div className="min-w-0">
                <h3 className="text-[16px] font-semibold text-[var(--text-primary)] truncate">
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5 truncate">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label="Close"
                className="h-8 w-8 inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] transition-colors duration-[120ms] cursor-pointer shrink-0"
              >
                <X size={16} weight="regular" />
              </button>
            </div>
            {confirmDiscard && (
              <div className="px-5 py-2.5 bg-[var(--warning-subtle)] border-b border-[var(--border-strong)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="font-medium text-[var(--warning)]">
                  لديك تغييرات غير محفوظة — هل تريد الإغلاق بدون حفظ؟
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDiscard(false);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--negative)] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    نعم، تجاهل
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-[11px] font-medium cursor-pointer"
                  >
                    البقاء
                  </button>
                </div>
              </div>
            )}
            <div className="p-5 overflow-y-auto flex-1 custom-scrollbar">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
