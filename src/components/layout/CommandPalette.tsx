"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import {
  MagnifyingGlass,
  Package,
  FileText,
  Users,
  ShoppingCart,
  BookOpen,
} from "@phosphor-icons/react";

export default function CommandPalette({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { products, customers, locale } = useERP();
  const isAr = locale === "ar";

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();
  const filteredProducts = products
    .filter(
      (p) =>
        p.nameAr.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    )
    .slice(0, 4);

  const filteredCustomers = customers
    .filter(
      (c) =>
        c.nameAr.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q)
    )
    .slice(0, 4);

  const navigateTo = (path: string) => {
    router.push(path);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-[var(--bg-overlay)]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] w-full max-w-lg shadow-[var(--shadow-pop)] overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[var(--border)] flex items-center gap-2.5">
          <MagnifyingGlass size={16} weight="regular" className="text-[var(--text-secondary)] shrink-0" />
          <input
            type="text"
            placeholder={
              isAr
                ? "ابحث عن صنف، عميل، فاتورة، أو شاشة..."
                : "Search products, customers, or screens..."
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            className="w-full bg-transparent text-[var(--text-primary)] text-[13px] focus:outline-none placeholder:text-[var(--text-muted)]"
          />
          <BdiCode className="px-1.5 py-0.5 bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded-[var(--radius-sm)] text-[10px] border border-[var(--border)]">
            ESC
          </BdiCode>
        </div>

        <div className="p-2 max-h-80 overflow-y-auto space-y-3 custom-scrollbar text-[13px]">
          <div>
            <div className="px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)]">
              {isAr ? "انتقال سريع" : "Quick Navigation"}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => navigateTo("/sales")}
                className="flex items-center gap-2 px-2.5 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] text-start cursor-pointer"
              >
                <FileText size={16} weight="regular" className="text-[var(--text-secondary)]" />
                <span>{isAr ? "فواتير المبيعات" : "Sales Invoices"}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo("/pos")}
                className="flex items-center gap-2 px-2.5 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] text-start cursor-pointer"
              >
                <ShoppingCart size={16} weight="regular" className="text-[var(--text-secondary)]" />
                <span>{isAr ? "نقطة البيع" : "POS Terminal"}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo("/inventory")}
                className="flex items-center gap-2 px-2.5 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] text-start cursor-pointer"
              >
                <Package size={16} weight="regular" className="text-[var(--text-secondary)]" />
                <span>{isAr ? "المنتجات والمخزون" : "Inventory"}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo("/accounting/journal")}
                className="flex items-center gap-2 px-2.5 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] text-start cursor-pointer"
              >
                <BookOpen size={16} weight="regular" className="text-[var(--text-secondary)]" />
                <span>{isAr ? "قيود اليومية" : "Journal Entries"}</span>
              </button>
            </div>
          </div>

          {filteredProducts.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)]">
                {isAr ? "الأصناف" : "Products"}
              </div>
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigateTo("/inventory")}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] text-start cursor-pointer"
                >
                  <span className="truncate">{isAr ? p.nameAr : p.nameEn}</span>
                  <BdiCode className="text-[11px] text-[var(--text-secondary)]">{p.sku}</BdiCode>
                </button>
              ))}
            </div>
          )}

          {filteredCustomers.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)]">
                {isAr ? "العملاء" : "Customers"}
              </div>
              {filteredCustomers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => navigateTo("/customers")}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] text-start cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Users size={15} weight="regular" className="text-[var(--text-secondary)] shrink-0" />
                    <span className="truncate">{isAr ? c.nameAr : c.nameEn}</span>
                  </span>
                  <BdiCode className="text-[11px] text-[var(--text-secondary)]">{c.code}</BdiCode>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
