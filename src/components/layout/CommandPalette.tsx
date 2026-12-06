"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useERP } from "@/context/erp-context";
import { cn } from "@/lib/utils";
import { Amount, BdiCode } from "@/components/ui/primitives/Numeric";
import { TwoDotsMark } from "@/components/ui/primitives/BrandMotifs";
import {
  MagnifyingGlass,
  Package,
  FileText,
  Users,
  ShoppingCart,
  BookOpen,
  SquaresFour,
  ChartBar,
  Wallet,
} from "@phosphor-icons/react";

interface PaletteEntry {
  id: string;
  group: "pages" | "invoices" | "customers" | "products";
  label: string;
  meta?: string;
  amount?: number;
  path: string;
  icon: React.ElementType;
}

export default function CommandPalette({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const router = useRouter();
  const { products, customers, salesInvoices, locale } = useERP();
  const isAr = locale === "ar";

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setActiveIdx(0);
    }
  }, [isOpen]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteEntry[] = [];

    const pages: PaletteEntry[] = [
      { id: "p-dash", group: "pages", label: isAr ? "لوحة العمل الرئيسية" : "Dashboard", path: "/", icon: SquaresFour },
      { id: "p-sales", group: "pages", label: isAr ? "فواتير المبيعات" : "Sales Invoices", path: "/sales", icon: FileText },
      { id: "p-pos", group: "pages", label: isAr ? "نقطة البيع (POS)" : "POS Terminal", path: "/pos", icon: ShoppingCart },
      { id: "p-inv", group: "pages", label: isAr ? "المخزون والأصناف" : "Inventory", path: "/inventory", icon: Package },
      { id: "p-je", group: "pages", label: isAr ? "قيود اليومية" : "Journal Entries", path: "/accounting/journal", icon: BookOpen },
      { id: "p-tr", group: "pages", label: isAr ? "الخزينة النقدية" : "Treasury", path: "/treasury", icon: Wallet },
      { id: "p-rep", group: "pages", label: isAr ? "التقارير المالية" : "Financial Reports", path: "/reports", icon: ChartBar },
    ];

    pages
      .filter((p) => !q || p.label.toLowerCase().includes(q) || p.path.includes(q))
      .slice(0, q ? 5 : 4)
      .forEach((p) => out.push(p));

    salesInvoices
      .filter(
        (inv) =>
          !q ||
          (inv.invoiceNumber || "").toLowerCase().includes(q) ||
          (inv.customerName || "").toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((inv) =>
        out.push({
          id: `inv-${inv.id}`,
          group: "invoices",
          label: inv.customerName || inv.invoiceNumber,
          meta: inv.invoiceNumber,
          amount: Number(inv.grandTotal) || 0,
          path: "/sales",
          icon: FileText,
        })
      );

    customers
      .filter(
        (c) =>
          !q ||
          (c.nameAr || "").toLowerCase().includes(q) ||
          (c.nameEn || "").toLowerCase().includes(q) ||
          (c.code || "").toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((c) =>
        out.push({
          id: `cust-${c.id}`,
          group: "customers",
          label: isAr ? c.nameAr : c.nameEn || c.nameAr,
          meta: c.code,
          path: "/customers",
          icon: Users,
        })
      );

    products
      .filter(
        (p) =>
          !q ||
          (p.nameAr || "").toLowerCase().includes(q) ||
          (p.nameEn || "").toLowerCase().includes(q) ||
          (p.sku || "").toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((p) =>
        out.push({
          id: `prod-${p.id}`,
          group: "products",
          label: isAr ? p.nameAr : p.nameEn || p.nameAr,
          meta: p.sku,
          path: "/inventory",
          icon: Package,
        })
      );

    return out;
  }, [query, salesInvoices, customers, products, isAr]);

  const safeIdx = Math.min(activeIdx, Math.max(0, entries.length - 1));

  const navigateTo = (path: string) => {
    router.push(path);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (entries.length > 0 ? (i + 1) % entries.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (entries.length > 0 ? (i - 1 + entries.length) % entries.length : 0));
      } else if (e.key === "Enter" && entries[safeIdx]) {
        e.preventDefault();
        navigateTo(entries[safeIdx].path);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, entries, safeIdx]);

  const groupLabels: Record<PaletteEntry["group"], string> = {
    pages: isAr ? "الشاشات" : "Pages",
    invoices: isAr ? "فواتير المبيعات" : "Invoices",
    customers: isAr ? "العملاء" : "Customers",
    products: isAr ? "الأصناف" : "Items",
  };

  const groupsOrder: PaletteEntry["group"][] = ["pages", "invoices", "customers", "products"];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-[var(--bg-overlay)]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-modal)] w-full max-w-xl shadow-[var(--shadow-pop)] overflow-hidden"
          >
            {/* Search Input */}
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center gap-2.5">
              <MagnifyingGlass size={16} weight="regular" className="text-[var(--brand)] shrink-0" />
              <input
                type="text"
                placeholder={
                  isAr
                    ? "ابحث عن شاشة، فاتورة، عميل، أو صنف..."
                    : "Search pages, invoices, customers, or items..."
                }
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                autoFocus
                className="w-full bg-transparent text-[var(--text-primary)] text-[13.5px] focus:outline-none placeholder:text-[var(--text-muted)]"
              />
              <BdiCode className="px-1.5 py-0.5 bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded-[var(--radius-sm)] text-[10.5px] border border-[var(--border)]">
                ESC
              </BdiCode>
            </div>

            {/* Results */}
            <div className="p-2 max-h-84 overflow-y-auto space-y-2.5 custom-scrollbar text-[13px]">
              {entries.length === 0 ? (
                <div className="py-10 flex flex-col items-center gap-2 text-[var(--text-secondary)]">
                  <TwoDotsMark size={6} tone="muted" />
                  <span>{isAr ? "لا توجد نتائج مطابقة" : "No matching results"}</span>
                </div>
              ) : (
                groupsOrder.map((grp) => {
                  const groupEntries = entries.filter((e) => e.group === grp);
                  if (groupEntries.length === 0) return null;
                  return (
                    <div key={grp}>
                      <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                        {groupLabels[grp]}
                      </div>
                      <div className="space-y-0.5">
                        {groupEntries.map((entry) => {
                          const flatIdx = entries.indexOf(entry);
                          const active = flatIdx === safeIdx;
                          const Icon = entry.icon;
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onMouseEnter={() => setActiveIdx(flatIdx)}
                              onClick={() => navigateTo(entry.path)}
                              className={cn(
                                "w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-md)] text-start cursor-pointer transition-colors duration-[120ms]",
                                active
                                  ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                                  : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                              )}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <Icon
                                  size={16}
                                  weight={active ? "duotone" : "regular"}
                                  className={cn(
                                    "shrink-0",
                                    active ? "text-[var(--brand)]" : "text-[var(--text-secondary)]"
                                  )}
                                />
                                <span className="truncate">{entry.label}</span>
                              </span>
                              <span className="flex items-center gap-2 shrink-0">
                                {entry.amount !== undefined && (
                                  <Amount value={entry.amount} className="text-[12px] font-medium" />
                                )}
                                {entry.meta && (
                                  <BdiCode
                                    className={cn(
                                      "text-[11px]",
                                      active ? "text-[var(--brand)]" : "text-[var(--text-secondary)]"
                                    )}
                                  >
                                    {entry.meta}
                                  </BdiCode>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Keyboard Hints Footer */}
            <div className="px-4 py-2 bg-[var(--bg-app)] border-t border-[var(--border)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>{isAr ? "استخدم الأسهم للتنقل و Enter للفتح" : "Use arrows to navigate, Enter to open"}</span>
              <BdiCode>↑ ↓ ↵</BdiCode>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
