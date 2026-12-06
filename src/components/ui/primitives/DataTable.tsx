"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn, formatNumber } from "@/lib/utils";
import {
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  CaretUpDown,
  Columns,
  Check,
} from "@phosphor-icons/react";
import { EmptyState } from "./EmptyState";
import { BdiCode } from "./Numeric";

export interface DataTableColumn<T> {
  id: string;
  header: string;
  align?: "start" | "center" | "end";
  numeric?: boolean;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  width?: number;
  minWidth?: number;
  resizable?: boolean;
  defaultHidden?: boolean;
  hideable?: boolean;
  cell: (row: T, rowIndex: number) => React.ReactNode;
  footer?: (rows: T[]) => React.ReactNode;
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;
  isAr?: boolean;
  loading?: boolean;
  selectable?: boolean;
  columnPicker?: boolean;
  selectedIds?: Set<string>;
  onSelectedIdsChange?: (ids: Set<string>) => void;
  bulkActions?: (selectedRows: T[], clearSelection: () => void) => React.ReactNode;
  defaultSort?: { columnId: string; direction: "asc" | "desc" };
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  maxHeightClass?: string;
  emptyMessage?: string;
  emptyDetail?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onRowDoubleClick?: (row: T) => void;
}

export function DataTable<T>({
  data,
  columns,
  getRowId,
  isAr = true,
  loading = false,
  selectable = false,
  columnPicker = false,
  selectedIds: controlledSelectedIds,
  onSelectedIdsChange,
  bulkActions,
  defaultSort,
  defaultPageSize = 25,
  pageSizeOptions = [15, 25, 50, 100],
  maxHeightClass = "max-h-[calc(100vh-300px)]",
  emptyMessage,
  emptyDetail,
  emptyActionLabel,
  onEmptyAction,
  onRowDoubleClick,
}: DataTableProps<T>) {
  const [sortState, setSortState] = useState<{
    columnId: string;
    direction: "asc" | "desc";
  } | null>(defaultSort || null);

  const [internalSelected, setInternalSelected] = useState<Set<string>>(new Set());
  const selectedIds = controlledSelectedIds ?? internalSelected;
  const setSelectedIds = onSelectedIdsChange ?? setInternalSelected;

  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const col of columns) {
      if (col.defaultHidden) initial.add(col.id);
    }
    return initial;
  });
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!colPickerOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (colPickerRef.current && !colPickerRef.current.contains(e.target as Node)) {
        setColPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [colPickerOpen]);

  const visibleColumns = useMemo(
    () => columns.filter((col) => !hiddenColumns.has(col.id)),
    [columns, hiddenColumns]
  );

  const toggleColumnVisibility = (colId: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(colId)) {
        next.delete(colId);
      } else {
        // Always keep at least 3 visible columns
        if (columns.length - next.size <= 3) return prev;
        next.add(colId);
      }
      return next;
    });
  };

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const col of columns) {
      if (col.width) initial[col.id] = col.width;
    }
    return initial;
  });

  const resizingRef = useRef<{
    colId: string;
    startX: number;
    startWidth: number;
    minWidth: number;
  } | null>(null);

  const startResize = (e: React.MouseEvent, col: DataTableColumn<T>) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).parentElement;
    const startWidth = columnWidths[col.id] || th?.getBoundingClientRect().width || 120;
    resizingRef.current = {
      colId: col.id,
      startX: e.clientX,
      startWidth,
      minWidth: col.minWidth || 72,
    };

    const onMouseMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const delta = isAr
        ? resizingRef.current.startX - ev.clientX
        : ev.clientX - resizingRef.current.startX;
      const nextWidth = Math.max(
        resizingRef.current.minWidth,
        Math.round(resizingRef.current.startWidth + delta)
      );
      setColumnWidths((prev) => ({
        ...prev,
        [resizingRef.current!.colId]: nextWidth,
      }));
    };

    const onMouseUp = () => {
      resizingRef.current = null;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const sortedData = useMemo(() => {
    if (!sortState) return data;
    const col = columns.find((c) => c.id === sortState.columnId);
    if (!col || !col.sortValue) return data;

    const factor = sortState.direction === "asc" ? 1 : -1;
    return [...data].sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (typeof av === "number" && typeof bv === "number") {
        return (av - bv) * factor;
      }
      return String(av).localeCompare(String(bv), isAr ? "ar" : "en") * factor;
    });
  }, [data, columns, sortState, isAr]);

  const totalCount = sortedData.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedData = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, safePage, pageSize]);

  const toggleSort = (col: DataTableColumn<T>) => {
    if (!col.sortable || !col.sortValue) return;
    setSortState((prev) => {
      if (!prev || prev.columnId !== col.id) {
        return { columnId: col.id, direction: "desc" };
      }
      if (prev.direction === "desc") {
        return { columnId: col.id, direction: "asc" };
      }
      return null;
    });
  };

  const allVisibleSelected =
    pagedData.length > 0 && pagedData.every((row) => selectedIds.has(getRowId(row)));
  const someVisibleSelected =
    pagedData.some((row) => selectedIds.has(getRowId(row))) && !allVisibleSelected;

  const toggleAllVisible = () => {
    const next = new Set(selectedIds);
    if (allVisibleSelected) {
      pagedData.forEach((row) => next.delete(getRowId(row)));
    } else {
      pagedData.forEach((row) => next.add(getRowId(row)));
    }
    setSelectedIds(next);
  };

  const toggleRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const selectedRows = useMemo(
    () => sortedData.filter((row) => selectedIds.has(getRowId(row))),
    [sortedData, selectedIds, getRowId]
  );

  const hasFooter = visibleColumns.some((c) => typeof c.footer === "function");

  const alignClass = (col: DataTableColumn<T>) => {
    const eff = col.align || (col.numeric ? "end" : "start");
    if (eff === "end") return "text-end";
    if (eff === "center") return "text-center";
    return "text-start";
  };

  const rangeStart = totalCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(totalCount, safePage * pageSize);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden flex flex-col">
      {/* Sliding Bulk-Action Bar */}
      <AnimatePresence initial={false}>
        {selectable && selectedRows.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="px-4 py-2.5 bg-[var(--brand-subtle)] border-b border-[var(--brand-subtle-border)] flex flex-wrap items-center justify-between gap-2 text-[12px]"
          >
            <div className="flex items-center gap-3">
              <span className="font-semibold text-[var(--brand)]">
                {isAr ? "تم تحديد" : "Selected"}{" "}
                <BdiCode>{formatNumber(selectedRows.length)}</BdiCode>
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer"
              >
                {isAr ? "إلغاء التحديد" : "Clear"}
              </button>
            </div>
            {bulkActions && (
              <div className="flex items-center gap-2">
                {bulkActions(selectedRows, () => setSelectedIds(new Set()))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className={cn("overflow-auto custom-scrollbar", maxHeightClass)}>
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-[var(--bg-subtle)]">
            <tr className="h-10 border-b border-[var(--border)]">
              {selectable && (
                <th className="sticky top-0 z-20 w-10 px-2.5 text-center bg-[var(--bg-subtle)] border-b border-[var(--border)]">
                  <input
                    type="checkbox"
                    aria-label={isAr ? "تحديد الكل" : "Select all"}
                    checked={allVisibleSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someVisibleSelected;
                    }}
                    onChange={toggleAllVisible}
                    className="w-3.5 h-3.5 accent-[var(--brand)] cursor-pointer align-middle"
                  />
                </th>
              )}
              {visibleColumns.map((col) => {
                const isSorted = sortState?.columnId === col.id;
                const widthStyle = columnWidths[col.id]
                  ? { width: `${columnWidths[col.id]}px`, minWidth: `${col.minWidth || 72}px` }
                  : col.minWidth
                  ? { minWidth: `${col.minWidth}px` }
                  : undefined;

                return (
                  <th
                    key={col.id}
                    style={widthStyle}
                    className={cn(
                      "sticky top-0 z-20 px-3 py-2 text-[12px] font-medium text-[var(--text-secondary)] bg-[var(--bg-subtle)] whitespace-nowrap select-none border-b border-[var(--border)]",
                      alignClass(col),
                      col.headerClassName
                    )}
                  >
                    {col.sortable && col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className={cn(
                          "inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-[120ms] cursor-pointer",
                          (col.align === "end" || col.numeric) && "flex-row-reverse"
                        )}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortState!.direction === "asc" ? (
                            <CaretUp size={12} weight="bold" className="text-[var(--brand)]" />
                          ) : (
                            <CaretDown size={12} weight="bold" className="text-[var(--brand)]" />
                          )
                        ) : (
                          <CaretUpDown size={12} weight="regular" className="text-[var(--text-muted)]" />
                        )}
                      </button>
                    ) : (
                      <span>{col.header}</span>
                    )}

                    {col.resizable !== false && (
                      <span
                        role="separator"
                        aria-orientation="vertical"
                        onMouseDown={(e) => startResize(e, col)}
                        className="absolute top-1.5 bottom-1.5 end-0 w-1.5 cursor-col-resize hover:bg-[var(--border-strong)] transition-colors"
                      />
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--border)]">
            {loading ? (
              Array.from({ length: 8 }).map((_, rIdx) => (
                <tr key={rIdx} className="h-10">
                  {selectable && (
                    <td className="px-2.5 text-center">
                      <div className="w-3.5 h-3.5 mx-auto rounded-[var(--radius-sm)] bg-[var(--bg-subtle)]" />
                    </td>
                  )}
                  {visibleColumns.map((col, cIdx) => (
                    <td key={col.id} className="px-3 py-2">
                      <div
                        className={cn(
                          "h-3 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)]",
                          (col.align === "end" || col.numeric) && "ms-auto"
                        )}
                        style={{
                          width: `${Math.max(38, 82 - ((rIdx * 11 + cIdx * 17) % 40))}%`,
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : pagedData.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.length + (selectable ? 1 : 0)}>
                  <EmptyState
                    message={
                      emptyMessage ||
                      (isAr ? "لا توجد سجلات مطابقة." : "No matching records found.")
                    }
                    detail={emptyDetail}
                    actionLabel={emptyActionLabel}
                    onAction={onEmptyAction}
                  />
                </td>
              </tr>
            ) : (
              pagedData.map((row, idx) => {
                const rowId = getRowId(row);
                const isSelected = selectedIds.has(rowId);
                return (
                  <tr
                    key={rowId}
                    onDoubleClick={() => onRowDoubleClick?.(row)}
                    className={cn(
                      "group h-10 transition-colors duration-[120ms]",
                      isSelected ? "bg-[var(--brand-subtle)]" : "hover:bg-[var(--bg-subtle)]",
                      onRowDoubleClick && "cursor-pointer"
                    )}
                  >
                    {selectable && (
                      <td className="w-10 px-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRow(rowId)}
                          className="w-3.5 h-3.5 accent-[var(--brand)] cursor-pointer align-middle"
                        />
                      </td>
                    )}
                    {visibleColumns.map((col) => (
                      <td
                        key={col.id}
                        className={cn(
                          "px-3 py-2 text-[var(--text-primary)] whitespace-nowrap",
                          alignClass(col),
                          col.numeric && "font-mono tabular-nums",
                          col.cellClassName
                        )}
                      >
                        {col.cell(row, (safePage - 1) * pageSize + idx)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>

          {!loading && hasFooter && sortedData.length > 0 && (
            <tfoot className="sticky bottom-0 z-10 bg-[var(--bg-subtle)] border-t border-[var(--border-strong)]">
              <tr className="h-10 font-semibold">
                {selectable && <td className="px-2.5 bg-[var(--bg-subtle)]" />}
                {visibleColumns.map((col) => (
                  <td
                    key={col.id}
                    className={cn(
                      "px-3 py-2 text-[13px] font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] whitespace-nowrap",
                      alignClass(col),
                      col.numeric && "font-mono tabular-nums"
                    )}
                  >
                    {col.footer ? col.footer(sortedData) : null}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Pagination + Optional Column Picker Footer */}
      <div className="px-3.5 py-2.5 bg-[var(--bg-surface)] border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--text-secondary)]">
        <div className="flex items-center gap-3 flex-wrap">
          <span>
            {isAr ? "عرض" : "Showing"}{" "}
            <BdiCode>
              {formatNumber(rangeStart)}–{formatNumber(rangeEnd)}
            </BdiCode>{" "}
            {isAr ? "من" : "of"} <BdiCode>{formatNumber(totalCount)}</BdiCode>
          </span>

          <div className="flex items-center gap-1.5">
            <span>{isAr ? "صفوف:" : "Rows:"}</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 px-1.5 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-[12px] font-mono tabular-nums text-[var(--text-primary)] cursor-pointer focus:outline-none focus:border-[var(--brand)] focus:shadow-[var(--focus-ring)]"
            >
              {pageSizeOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          {columnPicker && (
            <div ref={colPickerRef} className="relative">
              <button
                type="button"
                onClick={() => setColPickerOpen((o) => !o)}
                className={cn(
                  "h-7 px-2.5 rounded-[var(--radius-sm)] border inline-flex items-center gap-1.5 text-[12px] font-medium cursor-pointer transition-colors duration-[120ms]",
                  colPickerOpen
                    ? "bg-[var(--brand-subtle)] border-[var(--brand-subtle-border)] text-[var(--brand)]"
                    : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                )}
              >
                <Columns size={14} weight={colPickerOpen ? "duotone" : "regular"} />
                <span>{isAr ? "الأعمدة" : "Columns"}</span>
                <BdiCode className="text-[11px] opacity-80">
                  {visibleColumns.length}/{columns.length}
                </BdiCode>
              </button>

              {colPickerOpen && (
                <div className="absolute bottom-full start-0 mb-1.5 w-52 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-pop)] py-1.5 z-40">
                  <div className="px-3 py-1 text-[11px] font-medium text-[var(--text-muted)] border-b border-[var(--border)] mb-1">
                    {isAr ? "إظهار / إخفاء الأعمدة" : "Toggle columns"}
                  </div>
                  <div className="max-h-56 overflow-y-auto custom-scrollbar">
                    {columns
                      .filter((c) => c.hideable !== false && c.id !== "actions")
                      .map((col) => {
                        const visible = !hiddenColumns.has(col.id);
                        return (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => toggleColumnVisibility(col.id)}
                            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                          >
                            <span className="truncate">{col.header}</span>
                            <span
                              className={cn(
                                "w-4 h-4 rounded-[4px] border inline-flex items-center justify-center shrink-0 transition-colors",
                                visible
                                  ? "bg-[var(--brand)] border-[var(--brand)] text-[var(--brand-on)]"
                                  : "bg-[var(--bg-surface)] border-[var(--border-strong)]"
                              )}
                            >
                              {visible && <Check size={11} weight="bold" />}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label={isAr ? "السابق" : "Previous"}
            className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors duration-[120ms]"
          >
            {isAr ? <CaretRight size={14} weight="regular" /> : <CaretLeft size={14} weight="regular" />}
          </button>

          <BdiCode className="px-2 text-[var(--text-primary)]">
            {safePage} / {totalPages}
          </BdiCode>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label={isAr ? "التالي" : "Next"}
            className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors duration-[120ms]"
          >
            {isAr ? <CaretLeft size={14} weight="regular" /> : <CaretRight size={14} weight="regular" />}
          </button>
        </div>
      </div>
    </div>
  );
}
