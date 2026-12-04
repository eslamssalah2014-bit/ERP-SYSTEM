import React from "react";

interface TableSkeletonProps {
  rows?: number;
  columns?: number;
  summaryCards?: number;
  title?: string;
  isAr?: boolean;
}

export default function TableSkeleton({
  rows = 6,
  columns = 6,
  summaryCards = 4,
  isAr = true,
}: TableSkeletonProps) {
  return (
    <div className="space-y-4 select-none" dir={isAr ? "rtl" : "ltr"}>
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="h-5 w-44 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]" />
          <div className="h-3 w-64 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-24 bg-[var(--bg-subtle)] rounded-[var(--radius-md)]" />
          <div className="h-8 w-32 bg-[var(--bg-subtle)] rounded-[var(--radius-md)]" />
        </div>
      </div>

      {summaryCards > 0 && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[var(--border)]">
          {Array.from({ length: summaryCards }).map((_, i) => (
            <div key={i} className="px-4 py-3 space-y-2">
              <div className="h-3 w-24 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]" />
              <div className="h-6 w-32 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]" />
            </div>
          ))}
        </div>
      )}

      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <table className="w-full border-collapse">
          <thead>
            <tr className="h-10 bg-[var(--bg-subtle)] border-b border-[var(--border)]">
              {Array.from({ length: columns }).map((_, i) => (
                <th key={i} className="px-3 py-2">
                  <div className="h-3 w-20 bg-[var(--border)] rounded-[var(--radius-sm)]" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {Array.from({ length: rows }).map((_, rIdx) => (
              <tr key={rIdx} className="h-10">
                {Array.from({ length: columns }).map((_, cIdx) => (
                  <td key={cIdx} className="px-3 py-2">
                    <div
                      className="h-3 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]"
                      style={{
                        width: `${Math.max(40, 86 - ((rIdx * 7 + cIdx * 13) % 42))}%`,
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
