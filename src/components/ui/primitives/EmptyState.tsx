"use client";

import React from "react";
import { Button } from "./Button";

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
    <div className="py-10 px-4 text-center space-y-2">
      <p className="text-[14px] font-medium text-[var(--text-primary)]">{message}</p>
      {detail && <p className="text-[12px] text-[var(--text-secondary)]">{detail}</p>}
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
