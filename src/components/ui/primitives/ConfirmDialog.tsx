"use client";

import React from "react";
import Modal from "@/components/ui/Modal";
import { Button } from "./Button";
import { cn } from "@/lib/utils";

export interface ConfirmSummaryRow {
  label: string;
  value: string;
  mono?: boolean;
  tone?: "default" | "success" | "danger" | "warning" | "brand";
}

const VALUE_TONE_CLASSES = {
  default: "text-[var(--fg-primary)]",
  success: "text-[var(--semantic-success)]",
  danger: "text-[var(--semantic-danger)]",
  warning: "text-[var(--semantic-warning)]",
  brand: "text-[var(--accent)]",
};

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  summaryRows,
  warningNote,
  confirmLabel,
  cancelLabel,
  danger = false,
  loading = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  summaryRows?: ConfirmSummaryRow[];
  warningNote?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal isOpen={isOpen} onClose={() => !loading && onClose()} title={title} maxWidth="md">
      <div className="space-y-4">
        {description && (
          <p className="text-[13px] text-[var(--fg-secondary)] leading-relaxed">
            {description}
          </p>
        )}

        {summaryRows && summaryRows.length > 0 && (
          <div className="border border-[var(--border-hairline)] rounded-[var(--radius-md)] bg-[var(--bg-subtle)] divide-y divide-[var(--border-hairline)]">
            {summaryRows.map((row, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 px-3 py-2 text-[13px]"
              >
                <span className="text-[var(--fg-secondary)]">{row.label}</span>
                <span
                  className={cn(
                    "font-semibold",
                    row.mono && "font-mono tabular-nums",
                    VALUE_TONE_CLASSES[row.tone || "default"]
                  )}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        )}

        {warningNote && (
          <div
            className={cn(
              "px-3 py-2 rounded-[var(--radius-sm)] border text-[12px] leading-relaxed",
              danger
                ? "bg-[var(--semantic-danger-bg)] border-[var(--semantic-danger-border)] text-[var(--semantic-danger)]"
                : "bg-[var(--semantic-warning-bg)] border-[var(--semantic-warning-border)] text-[var(--semantic-warning)]"
            )}
          >
            {warningNote}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
