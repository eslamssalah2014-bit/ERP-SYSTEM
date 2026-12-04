"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { cn } from "@/lib/utils";
import {
  House,
  ShoppingCart,
  ShoppingBag,
  Package,
  Wallet,
  BookOpen,
  ChartBar,
  Monitor,
  CreditCard,
  GearSix,
  SlidersHorizontal,
  Plus,
  SidebarSimple,
  CaretDown,
  FileText,
  Receipt,
  Users,
  Truck,
  Warehouse,
  Bank,
  Buildings,
  Stack,
  ShieldCheck,
  ClockCounterClockwise,
} from "@phosphor-icons/react";

type RailSectionId =
  | "home"
  | "sales"
  | "purchases"
  | "inventory"
  | "treasury"
  | "accounting"
  | "reports";

interface SubLink {
  titleAr: string;
  titleEn: string;
  href: string;
  icon?: React.ElementType;
  badge?: string;
}

interface SubGroup {
  labelAr?: string;
  labelEn?: string;
  links: SubLink[];
}

interface RailSection {
  id: RailSectionId;
  shortAr: string;
  shortEn: string;
  titleAr: string;
  titleEn: string;
  defaultHref: string;
  quickCreateHref?: string;
  quickCreateLabelAr?: string;
  quickCreateLabelEn?: string;
  icon: React.ElementType;
  matchPrefixes: string[];
  groups: SubGroup[];
}

const RAIL_SECTIONS: RailSection[] = [
  {
    id: "home",
    shortAr: "الرئيسية",
    shortEn: "Home",
    titleAr: "الرئيسية",
    titleEn: "Home",
    defaultHref: "/",
    quickCreateHref: "/sales",
    quickCreateLabelAr: "فاتورة جديدة",
    quickCreateLabelEn: "New Invoice",
    icon: House,
    matchPrefixes: ["/"],
    groups: [
      {
        links: [
          { titleAr: "لوحة العمل", titleEn: "Dashboard", href: "/", icon: House },
          { titleAr: "فواتير المبيعات", titleEn: "Sales Invoices", href: "/sales", icon: FileText },
          { titleAr: "فواتير المشتريات", titleEn: "Purchase Invoices", href: "/purchases", icon: ShoppingBag },
          { titleAr: "نقطة البيع (POS)", titleEn: "POS Terminal", href: "/pos", icon: Monitor },
        ],
      },
      {
        labelAr: "الاختصارات اليومية",
        labelEn: "Daily Shortcuts",
        links: [
          { titleAr: "قيود اليومية", titleEn: "Journal Entries", href: "/accounting/journal", icon: BookOpen },
          { titleAr: "المنتجات والأصناف", titleEn: "Products & SKUs", href: "/inventory", icon: Package },
          { titleAr: "كشف حساب عميل", titleEn: "Customer Statement", href: "/customers/statement", icon: Users },
          { titleAr: "كشف حساب مورد", titleEn: "Supplier Statement", href: "/suppliers/statement", icon: Truck },
          { titleAr: "سندات القبض والصرف", titleEn: "Cash Vouchers", href: "/treasury/receipts", icon: Wallet },
          { titleAr: "ميزان المراجعة", titleEn: "Trial Balance", href: "/accounting/trial-balance", icon: ChartBar },
        ],
      },
    ],
  },
  {
    id: "sales",
    shortAr: "المبيعات",
    shortEn: "Sales",
    titleAr: "المبيعات والعملاء",
    titleEn: "Sales & Customers",
    defaultHref: "/sales",
    quickCreateHref: "/sales",
    quickCreateLabelAr: "فاتورة مبيعات",
    quickCreateLabelEn: "New Invoice",
    icon: ShoppingCart,
    matchPrefixes: ["/sales", "/customers"],
    groups: [
      {
        labelAr: "الفواتير والمبيعات",
        labelEn: "Invoices & Orders",
        links: [
          { titleAr: "فواتير المبيعات", titleEn: "Sales Invoices", href: "/sales", icon: FileText },
          { titleAr: "عروض الأسعار", titleEn: "Quotations", href: "/sales/quotations", icon: Receipt },
          { titleAr: "مرتجعات المبيعات", titleEn: "Sales Returns", href: "/sales/returns", icon: ClockCounterClockwise },
          { titleAr: "تقارير المبيعات", titleEn: "Sales Reports", href: "/sales/reports", icon: ChartBar },
        ],
      },
      {
        labelAr: "العملاء",
        labelEn: "Customers",
        links: [
          { titleAr: "سجل العملاء", titleEn: "Customers Directory", href: "/customers", icon: Users },
          { titleAr: "كشف حساب عميل", titleEn: "Customer Statement", href: "/customers/statement", icon: FileText },
          { titleAr: "أرصدة العملاء", titleEn: "Customer Balances", href: "/customers/report", icon: ChartBar },
        ],
      },
    ],
  },
  {
    id: "purchases",
    shortAr: "المشتريات",
    shortEn: "Purchases",
    titleAr: "المشتريات والموردون",
    titleEn: "Purchases & Suppliers",
    defaultHref: "/purchases",
    quickCreateHref: "/purchases",
    quickCreateLabelAr: "فاتورة شراء",
    quickCreateLabelEn: "New Bill",
    icon: ShoppingBag,
    matchPrefixes: ["/purchases", "/suppliers"],
    groups: [
      {
        labelAr: "المشتريات",
        labelEn: "Procurement",
        links: [
          { titleAr: "فواتير المشتريات", titleEn: "Purchase Invoices", href: "/purchases", icon: FileText },
          { titleAr: "أوامر الشراء", titleEn: "Purchase Orders", href: "/purchases/orders", icon: Receipt },
          { titleAr: "مرتجعات المشتريات", titleEn: "Purchase Returns", href: "/purchases/returns", icon: ClockCounterClockwise },
          { titleAr: "تقارير المشتريات", titleEn: "Purchase Reports", href: "/purchases/reports", icon: ChartBar },
        ],
      },
      {
        labelAr: "الموردون",
        labelEn: "Suppliers",
        links: [
          { titleAr: "سجل الموردين", titleEn: "Suppliers Directory", href: "/suppliers", icon: Truck },
          { titleAr: "كشف حساب مورد", titleEn: "Supplier Statement", href: "/suppliers/statement", icon: FileText },
          { titleAr: "أرصدة الموردين", titleEn: "Supplier Balances", href: "/suppliers/report", icon: ChartBar },
        ],
      },
    ],
  },
  {
    id: "inventory",
    shortAr: "المخزون",
    shortEn: "Stock",
    titleAr: "المخزون والمستودعات",
    titleEn: "Inventory & Warehouses",
    defaultHref: "/inventory",
    quickCreateHref: "/inventory",
    quickCreateLabelAr: "إضافة صنف",
    quickCreateLabelEn: "Add SKU",
    icon: Package,
    matchPrefixes: ["/inventory"],
    groups: [
      {
        labelAr: "إدارة المخزون",
        labelEn: "Stock Control",
        links: [
          { titleAr: "المنتجات والأصناف", titleEn: "Products & SKUs", href: "/inventory", icon: Package },
          { titleAr: "المستودعات والفروع", titleEn: "Warehouses", href: "/inventory/warehouses", icon: Warehouse },
          { titleAr: "كارت الصنف (Kardex)", titleEn: "Stock Kardex", href: "/inventory/kardex", icon: FileText },
        ],
      },
    ],
  },
  {
    id: "treasury",
    shortAr: "الخزينة",
    shortEn: "Cash",
    titleAr: "الخزينة والشيكات",
    titleEn: "Treasury & Checks",
    defaultHref: "/treasury",
    quickCreateHref: "/treasury/receipts",
    quickCreateLabelAr: "سند قبض",
    quickCreateLabelEn: "Cash Receipt",
    icon: Wallet,
    matchPrefixes: ["/treasury", "/checks"],
    groups: [
      {
        labelAr: "الخزينة النقدية",
        labelEn: "Cash Treasury",
        links: [
          { titleAr: "الخزائن والحسابات", titleEn: "Treasury Accounts", href: "/treasury", icon: Wallet },
          { titleAr: "سندات القبض", titleEn: "Cash Receipts", href: "/treasury/receipts", icon: Receipt },
          { titleAr: "سندات الصرف", titleEn: "Cash Payments", href: "/treasury/payments", icon: Receipt },
          { titleAr: "كشف حركة الخزينة", titleEn: "Cash Statement", href: "/treasury/statement", icon: FileText },
        ],
      },
      {
        labelAr: "الشيكات والبنوك",
        labelEn: "Checks & Banks",
        links: [
          { titleAr: "سجل الشيكات", titleEn: "Checks Register", href: "/checks", icon: Bank },
          { titleAr: "أوراق القبض", titleEn: "Receivable Checks", href: "/checks/receivable", icon: FileText },
          { titleAr: "أوراق الدفع", titleEn: "Payable Checks", href: "/checks/payable", icon: FileText },
          { titleAr: "حالات الشيكات", titleEn: "Check Statuses", href: "/checks/status", icon: ChartBar },
        ],
      },
    ],
  },
  {
    id: "accounting",
    shortAr: "المحاسبة",
    shortEn: "Ledger",
    titleAr: "الحسابات العامة والأصول",
    titleEn: "Accounting & Assets",
    defaultHref: "/accounting/coa",
    quickCreateHref: "/accounting/journal",
    quickCreateLabelAr: "قيد يومية",
    quickCreateLabelEn: "New Entry",
    icon: BookOpen,
    matchPrefixes: ["/accounting", "/cost-centers"],
    groups: [
      {
        labelAr: "الأستاذ العام",
        labelEn: "General Ledger",
        links: [
          { titleAr: "شجرة الحسابات", titleEn: "Chart of Accounts", href: "/accounting/coa", icon: BookOpen },
          { titleAr: "قيود اليومية", titleEn: "Journal Entries", href: "/accounting/journal", icon: FileText },
          { titleAr: "دفتر الأستاذ العام", titleEn: "General Ledger", href: "/accounting/ledger", icon: FileText },
          { titleAr: "ميزان المراجعة", titleEn: "Trial Balance", href: "/accounting/trial-balance", icon: ChartBar },
          { titleAr: "قائمة الدخل", titleEn: "Income Statement", href: "/accounting/income-statement", icon: ChartBar },
          { titleAr: "الميزانية العمومية", titleEn: "Balance Sheet", href: "/accounting/balance-sheet", icon: ChartBar },
          { titleAr: "القيد الافتتاحي", titleEn: "Opening Balance", href: "/accounting/opening-balance", icon: Receipt },
        ],
      },
      {
        labelAr: "الأصول ومراكز التكلفة",
        labelEn: "Assets & Cost Centers",
        links: [
          { titleAr: "سجل الأصول الثابتة", titleEn: "Fixed Assets", href: "/accounting/fixed-assets", icon: Buildings },
          { titleAr: "نسب الإهلاك", titleEn: "Depreciation Rates", href: "/accounting/depreciation", icon: ChartBar },
          { titleAr: "مراكز التكلفة", titleEn: "Cost Centers", href: "/cost-centers", icon: Stack },
          { titleAr: "تقرير مراكز التكلفة", titleEn: "Cost Center Report", href: "/cost-centers/report", icon: FileText },
        ],
      },
    ],
  },
  {
    id: "reports",
    shortAr: "التقارير",
    shortEn: "Reports",
    titleAr: "التقارير والرقابة",
    titleEn: "Reports & Audit",
    defaultHref: "/reports",
    icon: ChartBar,
    matchPrefixes: ["/reports", "/audit"],
    groups: [
      {
        labelAr: "التقارير والتدقيق",
        labelEn: "Analytics & Audit",
        links: [
          { titleAr: "التقارير التحليلية", titleEn: "Financial Reports", href: "/reports", icon: ChartBar },
          { titleAr: "سجل التدقيق والرقابة", titleEn: "Audit Trail", href: "/audit", icon: ShieldCheck },
          { titleAr: "تقارير المبيعات", titleEn: "Sales Reports", href: "/sales/reports", icon: FileText },
          { titleAr: "تقارير المشتريات", titleEn: "Purchase Reports", href: "/purchases/reports", icon: FileText },
        ],
      },
    ],
  },
];

function detectSectionFromPath(pathname: string | null): RailSectionId {
  if (!pathname || pathname === "/") return "home";
  for (const sec of RAIL_SECTIONS) {
    if (sec.id === "home") continue;
    if (sec.matchPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
      return sec.id;
    }
  }
  return "home";
}

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, organization, isPlatformAdmin, isLoadingData } = useERP();
  const isAr = locale === "ar";

  const detectedSection = useMemo(() => detectSectionFromPath(pathname), [pathname]);
  const [selectedSection, setSelectedSection] = useState<RailSectionId>(detectedSection);
  const [isDrawerCollapsed, setIsDrawerCollapsed] = useState(false);

  useEffect(() => {
    setSelectedSection(detectedSection);
  }, [detectedSection]);

  const activeSectionObj =
    RAIL_SECTIONS.find((s) => s.id === selectedSection) || RAIL_SECTIONS[0];
  const companyDisplayName = isAr ? organization.nameAr : organization.nameEn;

  const handleRailClick = (sec: RailSection) => {
    setSelectedSection(sec.id);
    if (isDrawerCollapsed) {
      setIsDrawerCollapsed(false);
    }
    // Navigate directly if clicking a different section so shortcuts feel instant
    if (detectedSection !== sec.id) {
      router.push(sec.defaultHref);
    }
  };

  return (
    <div className="flex h-screen shrink-0 select-none">
      {/* ================================================================= */}
      {/* 1. CLICKUP-STYLE DARK SHORTCUT ICON RAIL (OUTER STRIP)            */}
      {/* ================================================================= */}
      <nav
        aria-label={isAr ? "الاختصارات الرئيسية" : "Primary Shortcuts"}
        className="mokhalasa-icon-rail w-[var(--rail-width)] bg-[var(--rail-bg)] border-e border-[var(--rail-border)] flex flex-col items-center py-2.5 justify-between shrink-0"
      >
        {/* Top: Brand Mark + Main Module Shortcuts */}
        <div className="w-full flex flex-col items-center gap-1 px-1.5">
          {/* Brand Logo Tile */}
          <Link
            href="/"
            title={isAr ? "مخالصة" : "Mokhalasa"}
            className="w-9 h-9 mb-2 rounded-[var(--radius-md)] bg-[#FFFFFF] text-[#0E0F12] font-bold text-[15px] inline-flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
          >
            م
          </Link>

          {RAIL_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const isActive = selectedSection === sec.id && !pathname?.startsWith("/settings") && !pathname?.startsWith("/subscription") && !pathname?.startsWith("/super-admin") && !pathname?.startsWith("/pos");
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => handleRailClick(sec)}
                title={isAr ? sec.titleAr : sec.titleEn}
                className={cn(
                  "w-full py-1.5 px-1 rounded-[var(--radius-md)] flex flex-col items-center justify-center gap-0.5 transition-colors duration-[120ms] cursor-pointer",
                  isActive
                    ? "bg-[var(--rail-active)] text-[#FFFFFF]"
                    : "text-[var(--rail-fg)] hover:bg-[var(--rail-hover)] hover:text-[#FFFFFF]"
                )}
              >
                <Icon size={18} weight={isActive ? "fill" : "regular"} />
                <span className="text-[10px] font-medium leading-tight truncate max-w-full">
                  {isAr ? sec.shortAr : sec.shortEn}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bottom Utility Shortcuts (POS, Subscription, Settings, Platform Admin) */}
        <div className="w-full flex flex-col items-center gap-1 px-1.5 pt-2 border-t border-[var(--rail-border)]">
          <Link
            href="/pos"
            title={isAr ? "نقطة البيع السريعة (POS)" : "POS Terminal"}
            className={cn(
              "w-full py-1.5 px-1 rounded-[var(--radius-md)] flex flex-col items-center justify-center gap-0.5 transition-colors duration-[120ms]",
              pathname === "/pos"
                ? "bg-[var(--rail-active)] text-[#FFFFFF]"
                : "text-[var(--rail-fg)] hover:bg-[var(--rail-hover)] hover:text-[#FFFFFF]"
            )}
          >
            <Monitor size={17} weight={pathname === "/pos" ? "fill" : "regular"} />
            <span className="text-[10px] font-medium leading-tight">
              {isAr ? "الكاشير" : "POS"}
            </span>
          </Link>

          <Link
            href="/subscription"
            title={isAr ? "الاشتراك والباقات" : "Subscription"}
            className={cn(
              "w-full py-1.5 px-1 rounded-[var(--radius-md)] flex flex-col items-center justify-center gap-0.5 transition-colors duration-[120ms]",
              pathname === "/subscription"
                ? "bg-[var(--rail-active)] text-[#FFFFFF]"
                : "text-[var(--rail-fg)] hover:bg-[var(--rail-hover)] hover:text-[#FFFFFF]"
            )}
          >
            <CreditCard size={17} weight={pathname === "/subscription" ? "fill" : "regular"} />
            <span className="text-[10px] font-medium leading-tight">
              {isAr ? "الباقة" : "Plan"}
            </span>
          </Link>

          <Link
            href="/settings"
            title={isAr ? "الإعدادات" : "Settings"}
            className={cn(
              "w-full py-1.5 px-1 rounded-[var(--radius-md)] flex flex-col items-center justify-center gap-0.5 transition-colors duration-[120ms]",
              pathname === "/settings"
                ? "bg-[var(--rail-active)] text-[#FFFFFF]"
                : "text-[var(--rail-fg)] hover:bg-[var(--rail-hover)] hover:text-[#FFFFFF]"
            )}
          >
            <GearSix size={17} weight={pathname === "/settings" ? "fill" : "regular"} />
            <span className="text-[10px] font-medium leading-tight">
              {isAr ? "الإعدادات" : "Settings"}
            </span>
          </Link>

          {isPlatformAdmin && (
            <Link
              href="/super-admin"
              title={isAr ? "إدارة المنصة" : "Platform Admin"}
              className={cn(
                "w-full py-1.5 px-1 rounded-[var(--radius-md)] flex flex-col items-center justify-center gap-0.5 transition-colors duration-[120ms]",
                pathname?.startsWith("/super-admin")
                  ? "bg-[var(--rail-active)] text-[#FFFFFF]"
                  : "text-[var(--rail-fg)] hover:bg-[var(--rail-hover)] hover:text-[#FFFFFF]"
              )}
            >
              <SlidersHorizontal
                size={17}
                weight={pathname?.startsWith("/super-admin") ? "fill" : "regular"}
              />
              <span className="text-[10px] font-medium leading-tight">
                {isAr ? "المنصة" : "Admin"}
              </span>
            </Link>
          )}
        </div>
      </nav>

      {/* ================================================================= */}
      {/* 2. CLICKUP-STYLE CRISP FROST CONTEXT SIDEBAR (COLLAPSIBLE)        */}
      {/* ================================================================= */}
      {!isDrawerCollapsed ? (
        <aside className="w-[var(--sidebar-width)] bg-[var(--bg-sidebar)] border-e border-[var(--border-hairline)] flex flex-col h-screen shrink-0">
          {/* Section Title + Quick Action + Collapse */}
          <div className="h-[var(--topbar-height)] px-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[14px] font-semibold text-[var(--fg-primary)] truncate">
              {isAr ? activeSectionObj.titleAr : activeSectionObj.titleEn}
            </span>

            <div className="flex items-center gap-1 shrink-0">
              {activeSectionObj.quickCreateHref && (
                <Link
                  href={activeSectionObj.quickCreateHref}
                  title={
                    isAr
                      ? activeSectionObj.quickCreateLabelAr
                      : activeSectionObj.quickCreateLabelEn
                  }
                  className="h-6 w-6 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--fg-primary)] hover:bg-[var(--bg-hover)] transition-colors duration-[120ms]"
                >
                  <Plus size={13} weight="bold" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setIsDrawerCollapsed(true)}
                title={isAr ? "طي القائمة الجانبية" : "Collapse sidebar"}
                className="h-6 w-6 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--bg-hover)] transition-colors duration-[120ms] cursor-pointer"
              >
                <SidebarSimple size={15} weight="regular" />
              </button>
            </div>
          </div>

          {/* Active Company Pill (Clean & Crisp) */}
          <div className="px-2.5 py-2 border-b border-[var(--border-hairline)]">
            <div
              className="px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
              title={companyDisplayName || ""}
            >
              <span className="text-[12px] font-medium text-[var(--fg-primary)] truncate">
                {companyDisplayName || (isLoadingData ? "..." : "—")}
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--semantic-success)] shrink-0" />
            </div>
          </div>

          {/* Contextual Links for Selected Section */}
          <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-4 custom-scrollbar">
            {activeSectionObj.groups.map((group, gIdx) => (
              <div key={gIdx} className="space-y-0.5">
                {group.labelAr && (
                  <div className="px-2 pb-1 flex items-center justify-between text-[11px] font-medium text-[var(--fg-muted)]">
                    <span>{isAr ? group.labelAr : group.labelEn}</span>
                    <CaretDown size={11} weight="regular" />
                  </div>
                )}

                {group.links.map((link) => {
                  const Icon = link.icon;
                  const active = pathname === link.href;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={cn(
                        "h-8 px-2 rounded-[var(--radius-sm)] flex items-center gap-2 text-[13px] transition-colors duration-[120ms]",
                        active
                          ? "bg-[var(--bg-active)] text-[var(--fg-primary)] font-semibold"
                          : "text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] font-normal"
                      )}
                    >
                      {Icon && (
                        <Icon
                          size={15}
                          weight={active ? "fill" : "regular"}
                          className={cn(
                            "shrink-0",
                            active ? "text-[var(--fg-primary)]" : "text-[var(--fg-muted)]"
                          )}
                        />
                      )}
                      <span className="truncate">{isAr ? link.titleAr : link.titleEn}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>
      ) : (
        /* Slim Re-expand Trigger Strip when Secondary Drawer is Collapsed */
        <div className="w-7 bg-[var(--bg-sidebar)] border-e border-[var(--border-hairline)] flex flex-col items-center pt-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsDrawerCollapsed(false)}
            title={isAr ? "فتح القائمة الجانبية" : "Expand sidebar"}
            className="h-6 w-6 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors duration-[120ms]"
          >
            <SidebarSimple size={15} weight="regular" />
          </button>
        </div>
      )}
    </div>
  );
}
