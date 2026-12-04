"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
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
  SidebarSimple,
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

const STORAGE_KEY = "mokhalasa_sidebar_collapsed";

export default function Sidebar() {
  const pathname = usePathname();
  const { locale, isPlatformAdmin } = useERP();
  const isAr = locale === "ar";

  const [collapsed, setCollapsed] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "true") {
        setCollapsed(true);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handleReset = () => setOpenSections({});
    window.addEventListener("sanad_sidebar_reset", handleReset);
    return () => window.removeEventListener("sanad_sidebar_reset", handleReset);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const navGroups: NavGroup[] = [
    {
      labelAr: "لوحة العمل",
      labelEn: "Dashboard",
      items: [
        {
          titleAr: "الرئيسية",
          titleEn: "Dashboard",
          href: "/",
          icon: SquaresFour,
        },
        {
          titleAr: "نقطة البيع",
          titleEn: "POS Terminal",
          href: "/pos",
          icon: Monitor,
        },
      ],
    },
    {
      labelAr: "المبيعات والمشتريات",
      labelEn: "Sales & Purchases",
      items: [
        {
          titleAr: "المبيعات",
          titleEn: "Sales",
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
          titleAr: "المشتريات",
          titleEn: "Purchases",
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
      labelEn: "Inventory & Warehouses",
      items: [
        {
          titleAr: "المخزون والأصناف",
          titleEn: "Inventory",
          href: "/inventory",
          icon: Package,
        },
        {
          titleAr: "المستودعات",
          titleEn: "Warehouses",
          href: "/inventory/warehouses",
          icon: Warehouse,
          children: [
            { titleAr: "دليل المستودعات", titleEn: "Warehouses List", href: "/inventory/warehouses" },
            { titleAr: "كارت الصنف", titleEn: "Stock Kardex", href: "/inventory/kardex" },
          ],
        },
      ],
    },
    {
      labelAr: "المحاسبة والمالية",
      labelEn: "Accounting",
      items: [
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
          titleAr: "الخزينة النقدية",
          titleEn: "Treasury",
          href: "/treasury",
          icon: Wallet,
          children: [
            { titleAr: "الخزائن والحسابات", titleEn: "Treasury Accounts", href: "/treasury" },
            { titleAr: "سندات القبض", titleEn: "Cash Receipts", href: "/treasury/receipts" },
            { titleAr: "سندات الصرف", titleEn: "Cash Payments", href: "/treasury/payments" },
            { titleAr: "حركة الخزينة", titleEn: "Cash Statement", href: "/treasury/statement" },
          ],
        },
        {
          titleAr: "الشيكات والبنوك",
          titleEn: "Checks & Banks",
          href: "/checks",
          icon: Bank,
          children: [
            { titleAr: "سجل الشيكات", titleEn: "Checks Register", href: "/checks" },
            { titleAr: "أوراق القبض", titleEn: "Receivable Checks", href: "/checks/receivable" },
            { titleAr: "أوراق الدفع", titleEn: "Payable Checks", href: "/checks/payable" },
            { titleAr: "حالات الشيكات", titleEn: "Check Statuses", href: "/checks/status" },
          ],
        },
        {
          titleAr: "الأصول الثابتة",
          titleEn: "Fixed Assets",
          href: "/accounting/fixed-assets",
          icon: Buildings,
          children: [
            { titleAr: "سجل الأصول", titleEn: "Assets Register", href: "/accounting/fixed-assets" },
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
      labelAr: "التقارير والرقابة",
      labelEn: "Reports & Audit",
      items: [
        {
          titleAr: "التقارير المالية",
          titleEn: "Reports",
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
      ],
    },
  ];

  return (
    <aside
      style={{
        width: collapsed ? "var(--sidebar-collapsed)" : "var(--sidebar-expanded)",
      }}
      className="bg-[var(--bg-surface)] border-e border-[var(--border)] flex flex-col h-screen select-none shrink-0 transition-[width] duration-[150ms]"
    >
      {/* Top: Logo Only (Company/Branch Switchers Live Strictly in Top Bar) */}
      <div
        className={cn(
          "h-[var(--topbar-height)] border-b border-[var(--border)] flex items-center shrink-0",
          collapsed ? "justify-center px-2" : "px-4"
        )}
      >
        <Link href="/" title={isAr ? "مخالصة" : "Mokhalasa"}>
          <BrandLogo size="md" compact={collapsed} />
        </Link>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4 custom-scrollbar">
        {navGroups.map((group, gIdx) => (
          <div key={gIdx} className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[12px] font-medium text-[var(--text-muted)]">
                {isAr ? group.labelAr : group.labelEn}
              </div>
            )}

            {group.items.map((item) => {
              const Icon = item.icon;
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const isChildActive = item.children?.some((c) => pathname === c.href) || false;
              const isExactActive = pathname === item.href;
              const isOpen = openSections[item.href] ?? isChildActive;
              const label = isAr ? item.titleAr : item.titleEn;

              // Collapsed mode: icons only + tooltip on hover, navigate directly to item.href
              if (collapsed) {
                const active = isExactActive || isChildActive;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={label}
                    aria-label={label}
                    className={cn(
                      "relative h-9 w-full rounded-[var(--radius-sm)] flex items-center justify-center transition-colors duration-[120ms]",
                      active
                        ? "bg-[var(--brand-subtle)] text-[var(--brand)] border-s-2 border-[var(--brand)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    <Icon size={18} weight="regular" />
                  </Link>
                );
              }

              if (hasChildren) {
                return (
                  <div key={item.href}>
                    <button
                      type="button"
                      onClick={() => toggleSection(item.href)}
                      className={cn(
                        "w-full h-9 px-2.5 rounded-[var(--radius-sm)] flex items-center justify-between gap-2 text-[14px] transition-colors duration-[120ms] cursor-pointer",
                        isChildActive
                          ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium border-s-2 border-[var(--brand)]"
                          : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-normal"
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          size={18}
                          weight="regular"
                          className={cn(
                            "shrink-0",
                            isChildActive ? "text-[var(--brand)]" : "text-[var(--text-secondary)]"
                          )}
                        />
                        <span className="truncate">{label}</span>
                      </span>
                      <CaretDown
                        size={14}
                        weight="regular"
                        className={cn(
                          "shrink-0 transition-transform duration-[120ms]",
                          isChildActive ? "text-[var(--brand)]" : "text-[var(--text-muted)]",
                          isOpen ? "rotate-180" : ""
                        )}
                      />
                    </button>

                    {isOpen && (
                      <div className="mt-0.5 ms-4 ps-3 border-s border-[var(--border)] space-y-0.5">
                        {item.children!.map((child) => {
                          const active = pathname === child.href;
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              className={cn(
                                "h-8 px-2.5 rounded-[var(--radius-sm)] flex items-center text-[13px] truncate transition-colors duration-[120ms]",
                                active
                                  ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium border-s-2 border-[var(--brand)]"
                                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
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
                    "h-9 px-2.5 rounded-[var(--radius-sm)] flex items-center gap-2.5 text-[14px] transition-colors duration-[120ms]",
                    isExactActive
                      ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium border-s-2 border-[var(--brand)]"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-normal"
                  )}
                >
                  <Icon
                    size={18}
                    weight="regular"
                    className={cn(
                      "shrink-0",
                      isExactActive ? "text-[var(--brand)]" : "text-[var(--text-secondary)]"
                    )}
                  />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom: Settings + Platform Admin (admin only) + Collapse Toggle (NO User Card) */}
      <div className="p-2 border-t border-[var(--border)] space-y-0.5 shrink-0">
        {isPlatformAdmin && (
          <Link
            href="/super-admin"
            title={isAr ? "إدارة المنصة" : "Platform Admin"}
            className={cn(
              "h-9 rounded-[var(--radius-sm)] flex items-center gap-2.5 text-[14px] transition-colors duration-[120ms]",
              collapsed ? "justify-center px-0" : "px-2.5",
              pathname?.startsWith("/super-admin")
                ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium border-s-2 border-[var(--brand)]"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            )}
          >
            <SlidersHorizontal
              size={18}
              weight="regular"
              className={cn(
                "shrink-0",
                pathname?.startsWith("/super-admin")
                  ? "text-[var(--brand)]"
                  : "text-[var(--text-secondary)]"
              )}
            />
            {!collapsed && <span className="truncate">{isAr ? "إدارة المنصة" : "Platform Admin"}</span>}
          </Link>
        )}

        <Link
          href="/settings"
          title={isAr ? "الإعدادات" : "Settings"}
          className={cn(
            "h-9 rounded-[var(--radius-sm)] flex items-center gap-2.5 text-[14px] transition-colors duration-[120ms]",
            collapsed ? "justify-center px-0" : "px-2.5",
            pathname === "/settings"
              ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium border-s-2 border-[var(--brand)]"
              : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          )}
        >
          <GearSix
            size={18}
            weight="regular"
            className={cn(
              "shrink-0",
              pathname === "/settings" ? "text-[var(--brand)]" : "text-[var(--text-secondary)]"
            )}
          />
          {!collapsed && <span className="truncate">{isAr ? "الإعدادات" : "Settings"}</span>}
        </Link>

        <button
          type="button"
          onClick={toggleCollapsed}
          title={collapsed ? (isAr ? "توسيع القائمة" : "Expand sidebar") : (isAr ? "طي القائمة" : "Collapse sidebar")}
          className={cn(
            "w-full h-9 rounded-[var(--radius-sm)] flex items-center gap-2.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors duration-[120ms] cursor-pointer",
            collapsed ? "justify-center px-0" : "px-2.5"
          )}
        >
          <SidebarSimple size={18} weight="regular" className="shrink-0" />
          {!collapsed && <span className="truncate">{isAr ? "طي القائمة" : "Collapse"}</span>}
        </button>
      </div>
    </aside>
  );
}
