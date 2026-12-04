"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { cn } from "@/lib/utils";
import {
  SquaresFour,
  ShoppingCart,
  ShoppingBag,
  Package,
  Warehouse,
  Wallet,
  Bank,
  BookOpen,
  Buildings,
  Stack,
  ChartBar,
  ShieldCheck,
  GearSix,
  CreditCard,
  Monitor,
  CaretDown,
  SlidersHorizontal,
} from "@phosphor-icons/react";

interface NavItem {
  titleAr: string;
  titleEn: string;
  href: string;
  icon: React.ElementType;
  children?: { titleAr: string; titleEn: string; href: string }[];
}

interface NavGroup {
  labelAr: string;
  labelEn: string;
  items: NavItem[];
}

export default function Sidebar() {
  const pathname = usePathname();
  const { locale, organization, isPlatformAdmin, isLoadingData } = useERP();
  const isAr = locale === "ar";
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const handleReset = () => setOpenSections({});
    window.addEventListener("sanad_sidebar_reset", handleReset);
    return () => window.removeEventListener("sanad_sidebar_reset", handleReset);
  }, []);

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const navGroups: NavGroup[] = [
    {
      labelAr: "عام",
      labelEn: "General",
      items: [
        {
          titleAr: "لوحة العمل",
          titleEn: "Dashboard",
          href: "/",
          icon: SquaresFour,
        },
        {
          titleAr: "نقطة البيع (POS)",
          titleEn: "POS Terminal",
          href: "/pos",
          icon: Monitor,
        },
      ],
    },
    {
      labelAr: "العمليات التجارية",
      labelEn: "Commercial",
      items: [
        {
          titleAr: "المبيعات والعملاء",
          titleEn: "Sales & Customers",
          href: "/sales",
          icon: ShoppingCart,
          children: [
            { titleAr: "فواتير المبيعات", titleEn: "Sales Invoices", href: "/sales" },
            { titleAr: "عروض الأسعار", titleEn: "Quotations", href: "/sales/quotations" },
            { titleAr: "مرتجعات المبيعات", titleEn: "Sales Returns", href: "/sales/returns" },
            { titleAr: "سجل العملاء", titleEn: "Customers", href: "/customers" },
            { titleAr: "كشف حساب عميل", titleEn: "Customer Statement", href: "/customers/statement" },
            { titleAr: "تقارير المبيعات", titleEn: "Sales Reports", href: "/sales/reports" },
          ],
        },
        {
          titleAr: "المشتريات والموردون",
          titleEn: "Purchases & Suppliers",
          href: "/purchases",
          icon: ShoppingBag,
          children: [
            { titleAr: "فواتير المشتريات", titleEn: "Purchase Invoices", href: "/purchases" },
            { titleAr: "أوامر الشراء", titleEn: "Purchase Orders", href: "/purchases/orders" },
            { titleAr: "مرتجعات المشتريات", titleEn: "Purchase Returns", href: "/purchases/returns" },
            { titleAr: "سجل الموردين", titleEn: "Suppliers", href: "/suppliers" },
            { titleAr: "كشف حساب مورد", titleEn: "Supplier Statement", href: "/suppliers/statement" },
            { titleAr: "تقارير المشتريات", titleEn: "Purchase Reports", href: "/purchases/reports" },
          ],
        },
      ],
    },
    {
      labelAr: "المخزون والمستودعات",
      labelEn: "Inventory",
      items: [
        {
          titleAr: "المنتجات والأصناف",
          titleEn: "Products & SKUs",
          href: "/inventory",
          icon: Package,
        },
        {
          titleAr: "المستودعات وكارت الصنف",
          titleEn: "Warehouses & Kardex",
          href: "/inventory/warehouses",
          icon: Warehouse,
          children: [
            { titleAr: "المستودعات والفروع", titleEn: "Warehouses", href: "/inventory/warehouses" },
            { titleAr: "كارت الصنف (Kardex)", titleEn: "Stock Kardex", href: "/inventory/kardex" },
          ],
        },
      ],
    },
    {
      labelAr: "المالية والمحاسبة",
      labelEn: "Accounting",
      items: [
        {
          titleAr: "الخزينة النقدية",
          titleEn: "Cash & Treasury",
          href: "/treasury",
          icon: Wallet,
          children: [
            { titleAr: "الخزائن والحسابات", titleEn: "Treasury Accounts", href: "/treasury" },
            { titleAr: "سندات القبض", titleEn: "Cash Receipts", href: "/treasury/receipts" },
            { titleAr: "سندات الصرف", titleEn: "Cash Payments", href: "/treasury/payments" },
            { titleAr: "كشف حركة الخزينة", titleEn: "Cash Statement", href: "/treasury/statement" },
          ],
        },
        {
          titleAr: "الشيكات والبنوك",
          titleEn: "Checks & Banks",
          href: "/checks",
          icon: Bank,
          children: [
            { titleAr: "سجل الشيكات", titleEn: "Checks Ledger", href: "/checks" },
            { titleAr: "أوراق القبض", titleEn: "Receivable Checks", href: "/checks/receivable" },
            { titleAr: "أوراق الدفع", titleEn: "Payable Checks", href: "/checks/payable" },
            { titleAr: "حالات الشيكات", titleEn: "Check Statuses", href: "/checks/status" },
          ],
        },
        {
          titleAr: "الحسابات العامة",
          titleEn: "General Ledger",
          href: "/accounting/coa",
          icon: BookOpen,
          children: [
            { titleAr: "شجرة الحسابات", titleEn: "Chart of Accounts", href: "/accounting/coa" },
            { titleAr: "قيود اليومية", titleEn: "Journal Entries", href: "/accounting/journal" },
            { titleAr: "دفتر الأستاذ العام", titleEn: "General Ledger", href: "/accounting/ledger" },
            { titleAr: "ميزان المراجعة", titleEn: "Trial Balance", href: "/accounting/trial-balance" },
            { titleAr: "قائمة الدخل", titleEn: "Income Statement", href: "/accounting/income-statement" },
            { titleAr: "الميزانية العمومية", titleEn: "Balance Sheet", href: "/accounting/balance-sheet" },
            { titleAr: "القيد الافتتاحي", titleEn: "Opening Balance", href: "/accounting/opening-balance" },
          ],
        },
        {
          titleAr: "الأصول والإهلاك",
          titleEn: "Fixed Assets",
          href: "/accounting/fixed-assets",
          icon: Buildings,
          children: [
            { titleAr: "سجل الأصول الثابتة", titleEn: "Assets Register", href: "/accounting/fixed-assets" },
            { titleAr: "نسب الإهلاك", titleEn: "Depreciation Rates", href: "/accounting/depreciation" },
          ],
        },
        {
          titleAr: "مراكز التكلفة",
          titleEn: "Cost Centers",
          href: "/cost-centers",
          icon: Stack,
          children: [
            { titleAr: "دليل مراكز التكلفة", titleEn: "Directory", href: "/cost-centers" },
            { titleAr: "حركة مراكز التكلفة", titleEn: "Movement Report", href: "/cost-centers/report" },
          ],
        },
      ],
    },
    {
      labelAr: "التقارير والإدارة",
      labelEn: "Reports & Admin",
      items: [
        {
          titleAr: "التقارير المالية",
          titleEn: "Financial Reports",
          href: "/reports",
          icon: ChartBar,
        },
        {
          titleAr: "سجل التدقيق",
          titleEn: "Audit Trail",
          href: "/audit",
          icon: ShieldCheck,
        },
        {
          titleAr: "الاشتراك والباقات",
          titleEn: "Subscription",
          href: "/subscription",
          icon: CreditCard,
        },
        {
          titleAr: "الإعدادات",
          titleEn: "Settings",
          href: "/settings",
          icon: GearSix,
        },
        ...(isPlatformAdmin
          ? [
              {
                titleAr: "إدارة المنصة",
                titleEn: "Platform Admin",
                href: "/super-admin",
                icon: SlidersHorizontal,
              },
            ]
          : []),
      ],
    },
  ];

  const companyDisplayName = isAr ? organization.nameAr : organization.nameEn;

  return (
    <aside className="w-[var(--sidebar-width)] bg-[var(--bg-sidebar)] border-e border-[var(--border-hairline)] flex flex-col h-screen select-none shrink-0">
      {/* Brand + Active Company Header */}
      <div className="px-3.5 h-12 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] shrink-0">
        <Link href="/" className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-[var(--radius-sm)] bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-[12px] inline-flex items-center justify-center shrink-0">
            م
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-[14px] font-bold text-[var(--fg-primary)] truncate">
              {isAr ? "مخالصة" : "Mokhalasa"}
            </div>
          </div>
        </Link>
        <span className="text-[11px] font-mono tabular-nums text-[var(--fg-muted)] px-1.5 py-0.5 rounded-[3px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] shrink-0">
          ERP
        </span>
      </div>

      {/* Active Tenant Strip */}
      <div className="px-3 py-2 border-b border-[var(--border-hairline)]">
        <div
          className="px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
          title={companyDisplayName || ""}
        >
          <span className="text-[12px] font-semibold text-[var(--fg-primary)] truncate">
            {companyDisplayName || (isLoadingData ? "..." : "—")}
          </span>
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--semantic-success)] shrink-0" />
        </div>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3.5 custom-scrollbar">
        {navGroups.map((group, gIdx) => (
          <div key={gIdx} className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-semibold text-[var(--fg-muted)] tracking-wide">
              {isAr ? group.labelAr : group.labelEn}
            </div>

            {group.items.map((item) => {
              const Icon = item.icon;
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const isChildActive = item.children?.some((c) => pathname === c.href) || false;
              const isExactActive = pathname === item.href;
              const isOpen = openSections[item.href] ?? isChildActive;

              if (hasChildren) {
                return (
                  <div key={item.href}>
                    <button
                      type="button"
                      onClick={() => toggleSection(item.href)}
                      className={cn(
                        "w-full h-8 px-2.5 rounded-[var(--radius-sm)] flex items-center justify-between gap-2 text-[13px] transition-colors duration-[120ms] cursor-pointer",
                        isChildActive
                          ? "bg-[var(--accent-tint)] text-[var(--accent)] font-semibold"
                          : "text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] font-medium"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon size={18} weight="regular" className="shrink-0" />
                        <span className="truncate">{isAr ? item.titleAr : item.titleEn}</span>
                      </div>
                      <CaretDown
                        size={13}
                        weight="regular"
                        className={cn(
                          "shrink-0 transition-transform duration-[120ms]",
                          isOpen ? "rotate-180" : "icon-directional"
                        )}
                      />
                    </button>

                    {isOpen && (
                      <div className="mt-0.5 ms-4 ps-2.5 border-s border-[var(--border-hairline)] space-y-0.5">
                        {item.children!.map((child) => {
                          const active = pathname === child.href;
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              className={cn(
                                "block h-7 leading-7 px-2 rounded-[var(--radius-sm)] text-[12px] truncate transition-colors duration-[120ms]",
                                active
                                  ? "bg-[var(--accent-tint)] text-[var(--accent)] font-semibold"
                                  : "text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
                              )}
                            >
                              {isAr ? child.titleAr : child.titleEn}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "h-8 px-2.5 rounded-[var(--radius-sm)] flex items-center gap-2 text-[13px] transition-colors duration-[120ms]",
                    isExactActive
                      ? "bg-[var(--accent-tint)] text-[var(--accent)] font-semibold border-s-2 border-[var(--accent)]"
                      : "text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] font-medium"
                  )}
                >
                  <Icon size={18} weight="regular" className="shrink-0" />
                  <span className="truncate">{isAr ? item.titleAr : item.titleEn}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
