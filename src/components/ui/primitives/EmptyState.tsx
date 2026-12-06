"use client";

import React from "react";
import { Button } from "./Button";
import { TwoDotsMark } from "./BrandMotifs";

export function EmptyState({
  message,
  detail,
  actionLabel,
  onAction,
}: {
  message: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-12 px-4 text-center flex flex-col items-center gap-2">
      {/* Signature Two-Dots empty-state mark */}
      <TwoDotsMark size={7} tone="brand" className="mb-1 opacity-75" />
      <p className="text-[14px] font-medium text-[var(--text-primary)]">{message}</p>
      {detail && <p className="text-[13px] text-[var(--text-secondary)] max-w-sm">{detail}</p>}
      {actionLabel && onAction && (
        <div className="pt-2">
          <Button variant="primary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
