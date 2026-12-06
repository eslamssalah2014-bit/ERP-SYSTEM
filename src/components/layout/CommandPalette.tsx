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
  Sparkle,
  ClockCounterClockwise,
} from "@phosphor-icons/react";

interface PaletteEntry {
  id: string;
  group: "intent" | "recent" | "pages" | "invoices" | "customers" | "products" | "accounts";
  label: string;
  meta?: string;
  amount?: number;
  path: string;
  icon: React.ElementType;
}

const RECENT_STORAGE_KEY = "mokhalasa_recent_search_v1";

export default function CommandPalette({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [recentItems, setRecentItems] = useState<Array<{ label: string; path: string; meta?: string }>>([]);
  const router = useRouter();
  const { products, customers, salesInvoices, accounts, locale } = useERP();
  const isAr = locale === "ar";

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setActiveIdx(0);
      try {
        const raw = localStorage.getItem(RECENT_STORAGE_KEY);
        if (raw) setRecentItems(JSON.parse(raw).slice(0, 3));
      } catch {}
    }
  }, [isOpen]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const rawQ = query.trim();
    const q = rawQ.toLowerCase();
    const out: PaletteEntry[] = [];

    // 1. Smart Intent Phrases (e.g., "فواتير غير مسددة احمد" / "رصيد عسل" / "متأخرة")
    if (q) {
      const unpaidMatch = q.match(/(?:فواتير\s*)?(?:غير مسددة|متأخرة|unpaid|overdue)\s*(.*)/i);
      if (unpaidMatch) {
        const extra = (unpaidMatch[1] || "").trim();
        out.push({
          id: "intent-unpaid",
          group: "intent",
          label: extra
            ? isAr
              ? `عرض الفواتير غير المسددة: "${extra}"`
              : `Unpaid invoices matching "${extra}"`
            : isAr
            ? "عرض كل الفواتير غير المسددة"
            : "View all unpaid invoices",
          meta: isAr ? "فلتر ذكي" : "Smart filter",
          path: extra
            ? `/sales?status=unpaid&q=${encodeURIComponent(extra)}`
            : "/sales?status=unpaid",
          icon: Sparkle,
        });
      }

      const stockMatch = q.match(/(?:رصيد|مخزون|stock)\s+(.+)/i);
      if (stockMatch) {
        const term = stockMatch[1].trim();
        const matchedProd = products.find(
          (p) =>
            p.nameAr.toLowerCase().includes(term.toLowerCase()) ||
            p.nameEn.toLowerCase().includes(term.toLowerCase()) ||
            p.sku.toLowerCase().includes(term.toLowerCase())
        );
        if (matchedProd) {
          const totalQty = Object.values(matchedProd.warehouseStock || {}).reduce((a, b) => a + b, 0);
          out.push({
            id: `intent-stock-${matchedProd.id}`,
            group: "intent",
            label: isAr
              ? `رصيد ${matchedProd.nameAr}: ${totalQty} وحدة`
              : `${matchedProd.nameEn} stock: ${totalQty}`,
            meta: matchedProd.sku,
            path: `/inventory/kardex?productId=${matchedProd.id}`,
            icon: Package,
          });
        }
      }
    }

    // 2. When query is empty: show recent items first
    if (!q && recentItems.length > 0) {
      recentItems.forEach((r, idx) => {
        out.push({
          id: `recent-${idx}`,
          group: "recent",
          label: r.label,
          meta: r.meta,
          path: r.path,
          icon: ClockCounterClockwise,
        });
      });
    }

    // 3. Pages / Suggested Actions
    const pages: PaletteEntry[] = [
      { id: "p-dash", group: "pages", label: isAr ? "مركز القرار (لوحة العمل)" : "Dashboard", path: "/", icon: SquaresFour },
      { id: "p-sales", group: "pages", label: isAr ? "فواتير المبيعات" : "Sales Invoices", path: "/sales", icon: FileText },
      { id: "p-pos", group: "pages", label: isAr ? "نقطة البيع (POS)" : "POS Terminal", path: "/pos", icon: ShoppingCart },
      { id: "p-inv", group: "pages", label: isAr ? "المخزون والأصناف" : "Inventory", path: "/inventory", icon: Package },
      { id: "p-je", group: "pages", label: isAr ? "قيود اليومية" : "Journal Entries", path: "/accounting/journal", icon: BookOpen },
      { id: "p-tr", group: "pages", label: isAr ? "الخزينة النقدية" : "Treasury", path: "/treasury", icon: Wallet },
      { id: "p-rep", group: "pages", label: isAr ? "التقارير المالية والمخزنية" : "Reports", path: "/reports", icon: ChartBar },
    ];

    pages
      .filter((p) => !q || p.label.toLowerCase().includes(q) || p.path.includes(q))
      .slice(0, q ? 5 : 4)
      .forEach((p) => out.push(p));

    if (q) {
      // 4. Invoices
      salesInvoices
        .filter(
          (inv) =>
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
            path: `/sales?q=${encodeURIComponent(inv.invoiceNumber)}`,
            icon: FileText,
          })
        );

      // 5. Customers
      customers
        .filter(
          (c) =>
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
            path: `/customers/statement?customerId=${c.id}`,
            icon: Users,
          })
        );

      // 6. Products
      products
        .filter(
          (p) =>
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
            path: `/inventory/kardex?productId=${p.id}`,
            icon: Package,
          })
        );

      // 7. Accounts (Chart of Accounts)
      accounts
        .filter(
          (a) =>
            (a.nameAr || "").toLowerCase().includes(q) ||
            (a.nameEn || "").toLowerCase().includes(q) ||
            (a.code || "").toLowerCase().includes(q)
        )
        .slice(0, 3)
        .forEach((a) =>
          out.push({
            id: `acc-${a.id}`,
            group: "accounts",
            label: isAr ? a.nameAr : a.nameEn || a.nameAr,
            meta: a.code,
            path: "/accounting/ledger",
            icon: BookOpen,
          })
        );
    }

    return out;
  }, [query, recentItems, salesInvoices, customers, products, accounts, isAr]);

  const safeIdx = Math.min(activeIdx, Math.max(0, entries.length - 1));

  const navigateTo = (entry: PaletteEntry) => {
    try {
      const next = [
        { label: entry.label, path: entry.path, meta: entry.meta },
        ...recentItems.filter((r) => r.path !== entry.path),
      ].slice(0, 5);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    router.push(entry.path);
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
        navigateTo(entries[safeIdx]);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, entries, safeIdx]);

  const groupLabels: Record<PaletteEntry["group"], string> = {
    intent: isAr ? "إجراء ذكي مقترح" : "Smart Action",
    recent: isAr ? "الأخيرة" : "Recent",
    pages: isAr ? "إجراءات وشاشات مقترحة" : "Suggested Pages",
    invoices: isAr ? "فواتير المبيعات" : "Invoices",
    customers: isAr ? "العملاء" : "Customers",
    products: isAr ? "الأصناف" : "Items",
    accounts: isAr ? "دليل الحسابات" : "Accounts",
  };

  const groupsOrder: PaletteEntry["group"][] = [
    "intent",
    "recent",
    "pages",
    "invoices",
    "customers",
    "products",
    "accounts",
  ];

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
                    ? "جرّب: فواتير غير مسددة، رصيد صنف، عميل، أو حساب..."
                    : "Try: unpaid invoices, stock item, customer, or account..."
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
            <div className="p-2 max-h-88 overflow-y-auto space-y-2.5 custom-scrollbar text-[13px]">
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
                              onClick={() => navigateTo(entry)}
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
