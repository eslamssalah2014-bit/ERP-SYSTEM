"use client";

import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { TwoDotsMark } from "./BrandMotifs";

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  unsaved?: boolean;
  unsavedLabel?: string;
  widthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Slide-in side Drawer for create/edit ERP forms instead of full page jumps.
 * Enters from inline-end in 180ms ease-out, radius 10px, optional Two-Dots unsaved indicator.
 */
export function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  unsaved = false,
  unsavedLabel = "تغييرات غير محفوظة",
  widthClass = "max-w-4xl",
  footer,
  children,
}: DrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.4, 0, 0.2, 1] }}
            onMouseDown={onClose}
            className="fixed inset-0 bg-[var(--bg-overlay)]"
          />

          {/* Sliding Panel */}
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "relative z-10 w-full h-full bg-[var(--bg-surface)] text-[var(--text-primary)] border-s border-[var(--border-strong)] rounded-s-[var(--radius-modal)] shadow-[var(--shadow-pop)] flex flex-col overflow-hidden",
              widthClass
            )}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4 shrink-0 bg-[var(--bg-surface)]">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-[16px] font-semibold text-[var(--text-primary)] truncate">
                    {title}
                  </h2>
                  {unsaved && (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--warning-subtle)] text-[var(--warning)] text-[11px] font-medium">
                      <TwoDotsMark size={4} tone="warning" />
                      <span>{unsavedLabel}</span>
                    </span>
                  )}
                </div>
                {subtitle && (
                  <p className="text-[12px] text-[var(--text-secondary)] truncate">{subtitle}</p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms] cursor-pointer shrink-0"
              >
                <X size={16} weight="regular" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 custom-scrollbar">
              {children}
            </div>

            {/* Sticky Footer */}
            {footer && (
              <div className="px-6 py-3.5 border-t border-[var(--border)] bg-[var(--bg-app)] shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
