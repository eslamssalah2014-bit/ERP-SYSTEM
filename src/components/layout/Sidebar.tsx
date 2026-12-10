"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
import { cn } from "@/lib/utils";
import {
  SquaresFour,
  ShoppingCart,
  ShoppingBag,
  Warehouse,
  Monitor,
  Wallet,
  Bank,
  TreeStructure,
  Notebook,
  BookOpen,
  Scales,
  FileText,
  TrendUp,
  Buildings,
  Stack,
  Columns,
  ChartBar,
  ShieldCheck,
  CreditCard,
  SlidersHorizontal,
  GearSix,
  CaretDown,
  SidebarSimple,
  X,
} from "@phosphor-icons/react";

interface SubNavItem {
  titleAr: string;
  titleEn: string;
  href: string;
  matchPrefixes?: string[];
}

interface NavItem {
  key: string;
  titleAr: string;
  titleEn: string;
  href?: string;
  icon: React.ElementType;
  children?: SubNavItem[];
  matchPrefixes?: string[];
}

interface NavGroup {
  key: string;
  labelAr: string;
  labelEn: string;
  items: NavItem[];
}

const STORAGE_KEY = "mokhalasa_sidebar_collapsed";

/**
 * Signature Phosphor icon crossfade:
 * inactive = regular in --text-secondary, active = duotone in --brand (150ms).
 */
function SidebarIcon({
  icon: Icon,
  active,
}: {
  icon: React.ElementType;
  active: boolean;
}) {
  return (
    <span className="relative inline-flex items-center justify-center w-[18px] h-[18px] shrink-0">
      <Icon
        size={18}
        weight="regular"
        className={cn(
          "absolute inset-0 text-[var(--text-secondary)] transition-opacity duration-[150ms]",
          active ? "opacity-0" : "opacity-100"
        )}
      />
      <Icon
        size={18}
        weight="duotone"
        className={cn(
          "absolute inset-0 text-[var(--brand)] transition-opacity duration-[150ms]",
          active ? "opacity-100" : "opacity-0"
        )}
      />
    </span>
  );
}

/**
 * Signature 3px slanted-cut violet indicator bar that slides between active items.
 */
function ActiveSlantedBar() {
  return (
    <motion.span
      layoutId="mk-sidebar-active-bar"
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      aria-hidden="true"
      className="mk-slanted-bar absolute start-0 top-1.5 bottom-1.5 w-[3px] bg-[var(--brand)]"
    />
  );
}

function matchesSubItem(pathname: string, sub: SubNavItem): boolean {
  if (pathname === sub.href) return true;
  if (sub.matchPrefixes?.some((p) => pathname.startsWith(p))) return true;
  return false;
}

function matchesNavItem(pathname: string, item: NavItem): boolean {
  if (item.children && item.children.length > 0) {
    return item.children.some((c) => matchesSubItem(pathname, c));
  }
  if (!item.href) return false;
  if (item.href === "/") return pathname === "/";
  if (pathname === item.href) return true;
  if (item.matchPrefixes?.some((p) => pathname.startsWith(p))) return true;
  return false;
}

export default function Sidebar() {
  const pathname = usePathname() || "/";
  const { locale, direction, isPlatformAdmin, currentUser } = useERP();
  const isAr = locale === "ar";
  const isRtl = direction === "rtl";
  const isSuperAdmin = isPlatformAdmin || currentUser?.role === "super_admin";

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);

  // Collapsed mode: active flyout menu & active link tooltip
  const [flyout, setFlyout] = useState<{
    item: NavItem;
    top: number;
    left?: number;
    right?: number;
    triggerEl: HTMLElement | null;
  } | null>(null);

  const [tooltip, setTooltip] = useState<{
    label: string;
    top: number;
    left?: number;
    right?: number;
  } | null>(null);

  const asideRef = useRef<HTMLElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navGroups = useMemo<NavGroup[]>(
    () => [
      {
        key: "warehouse_accounts",
        labelAr: "حسابات المخازن",
        labelEn: "Inventory & Trade",
        items: [
          {
            key: "sales",
            titleAr: "المبيعات",
            titleEn: "Sales",
            icon: ShoppingCart,
            children: [
              { titleAr: "فواتير المبيعات", titleEn: "Sales Invoices", href: "/sales" },
              { titleAr: "عروض الأسعار", titleEn: "Quotations", href: "/sales/quotations" },
              { titleAr: "مرتجعات المبيعات", titleEn: "Sales Returns", href: "/sales/returns" },
              { titleAr: "سجل العملاء", titleEn: "Customers", href: "/customers" },
              {
                titleAr: "كشف حساب عميل",
                titleEn: "Customer Statement",
                href: "/customers/statement",
                matchPrefixes: ["/customers/statement/"],
              },
              { titleAr: "تقرير أرصدة العملاء", titleEn: "Customer Balances", href: "/customers/report" },
              { titleAr: "تقارير المبيعات", titleEn: "Sales Reports", href: "/sales/reports" },
            ],
          },
          {
            key: "purchases",
            titleAr: "المشتريات",
            titleEn: "Purchases",
            icon: ShoppingBag,
            children: [
              { titleAr: "فواتير المشتريات", titleEn: "Purchase Invoices", href: "/purchases" },
              { titleAr: "أوامر الشراء", titleEn: "Purchase Orders", href: "/purchases/orders" },
              { titleAr: "مرتجعات المشتريات", titleEn: "Purchase Returns", href: "/purchases/returns" },
              { titleAr: "سجل الموردين", titleEn: "Suppliers", href: "/suppliers" },
              { titleAr: "كشف حساب مورد", titleEn: "Supplier Statement", href: "/suppliers/statement" },
              { titleAr: "تقرير أرصدة الموردين", titleEn: "Supplier Balances", href: "/suppliers/report" },
              { titleAr: "تقارير المشتريات", titleEn: "Purchase Reports", href: "/purchases/reports" },
            ],
          },
          {
            key: "warehouses",
            titleAr: "المخازن",
            titleEn: "Warehouses",
            icon: Warehouse,
            children: [
              { titleAr: "المنتجات والأصناف", titleEn: "Products & Stock", href: "/inventory" },
              { titleAr: "دليل المستودعات", titleEn: "Warehouses List", href: "/inventory/warehouses" },
              { titleAr: "تسوية المخزون", titleEn: "Stock Adjustments", href: "/inventory/adjustments" },
              { titleAr: "كارت الصنف", titleEn: "Stock Kardex", href: "/inventory/kardex" },
            ],
          },
          {
            key: "pos",
            titleAr: "نقطة البيع",
            titleEn: "Point of Sale",
            icon: Monitor,
            children: [
              { titleAr: "شاشة الكاشير", titleEn: "POS Terminal", href: "/pos" },
              { titleAr: "ورديات الكاشير", titleEn: "POS Shifts", href: "/pos/shifts" },
              { titleAr: "تقارير نقطة البيع", titleEn: "POS Reports", href: "/pos/reports" },
            ],
          },
        ],
      },
      {
        key: "cash_and_banks",
        labelAr: "النقدية والبنوك",
        labelEn: "Cash & Banks",
        items: [
          {
            key: "treasury",
            titleAr: "الخزينة والنقدية",
            titleEn: "Treasury & Cash",
            icon: Wallet,
            children: [
              { titleAr: "الخزائن والحسابات", titleEn: "Treasury Accounts", href: "/treasury" },
              { titleAr: "سندات القبض", titleEn: "Cash Receipts", href: "/treasury/receipts" },
              { titleAr: "سندات الصرف", titleEn: "Cash Payments", href: "/treasury/payments" },
              { titleAr: "سجل السندات", titleEn: "Vouchers Register", href: "/treasury/vouchers" },
              { titleAr: "حركة الخزينة", titleEn: "Cash Statement", href: "/treasury/statement" },
            ],
          },
          {
            key: "checks",
            titleAr: "الشيكات والبنوك",
            titleEn: "Cheques & Banks",
            icon: Bank,
            children: [
              { titleAr: "سجل الشيكات", titleEn: "Cheques Register", href: "/checks" },
              { titleAr: "أوراق القبض", titleEn: "Receivable Cheques", href: "/checks/receivable" },
              { titleAr: "أوراق الدفع", titleEn: "Payable Cheques", href: "/checks/payable" },
              { titleAr: "حالات الشيكات", titleEn: "Cheque Statuses", href: "/checks/status" },
              {
                titleAr: "تقارير الشيكات",
                titleEn: "Cheque Reports",
                href: "/checks/reports",
                matchPrefixes: ["/checks/report-payable", "/checks/report-receivable", "/checks/bank-statement"],
              },
            ],
          },
        ],
      },
      {
        key: "financial_accounting",
        labelAr: "المحاسبة المالية",
        labelEn: "Financial Accounting",
        items: [
          {
            key: "coa",
            titleAr: "الدليل المحاسبي",
            titleEn: "Chart of Accounts",
            href: "/accounting/coa",
            icon: TreeStructure,
          },
          {
            key: "journal",
            titleAr: "قيود اليومية",
            titleEn: "Journal Entries",
            href: "/accounting/journal",
            icon: Notebook,
          },
          {
            key: "ledger",
            titleAr: "دفتر الأستاذ العام",
            titleEn: "General Ledger",
            href: "/accounting/ledger",
            icon: BookOpen,
          },
          {
            key: "trial_balance",
            titleAr: "ميزان المراجعة",
            titleEn: "Trial Balance",
            href: "/accounting/trial-balance",
            icon: Scales,
          },
        ],
      },
      {
        key: "closing_accounts",
        labelAr: "الحسابات الختامية",
        labelEn: "Closing Accounts",
        items: [
          {
            key: "opening_balance",
            titleAr: "القيد الافتتاحي",
            titleEn: "Opening Balance",
            href: "/accounting/opening-balance",
            icon: FileText,
          },
          {
            key: "income_statement",
            titleAr: "قائمة الدخل",
            titleEn: "Income Statement",
            href: "/accounting/income-statement",
            icon: TrendUp,
          },
          {
            key: "fixed_assets",
            titleAr: "الأصول الثابتة والإهلاك",
            titleEn: "Fixed Assets & Depreciation",
            icon: Buildings,
            children: [
              { titleAr: "سجل الأصول الثابتة", titleEn: "Fixed Assets Register", href: "/accounting/fixed-assets" },
              { titleAr: "الإهلاك والترحيل", titleEn: "Depreciation", href: "/accounting/depreciation" },
            ],
          },
          {
            key: "cost_centers",
            titleAr: "مراكز التكلفة",
            titleEn: "Cost Centers",
            icon: Stack,
            children: [
              { titleAr: "دليل مراكز التكلفة", titleEn: "Cost Centers Directory", href: "/cost-centers" },
              { titleAr: "حركة مراكز التكلفة", titleEn: "Cost Center Movements", href: "/cost-centers/report" },
            ],
          },
          {
            key: "balance_sheet",
            titleAr: "الميزانية العمومية",
            titleEn: "Balance Sheet",
            href: "/accounting/balance-sheet",
            icon: Columns,
          },
        ],
      },
      {
        key: "reports_and_audit",
        labelAr: "التقارير والرقابة",
        labelEn: "Reports & Audit",
        items: [
          {
            key: "reports",
            titleAr: "التقارير المالية",
            titleEn: "Financial Reports",
            href: "/reports",
            icon: ChartBar,
          },
          {
            key: "audit",
            titleAr: "سجل التدقيق والرقابة",
            titleEn: "Audit Trail",
            href: "/audit",
            icon: ShieldCheck,
          },
          {
            key: "subscription",
            titleAr: "الاشتراك والباقات",
            titleEn: "Subscription & Plans",
            href: "/subscription",
            icon: CreditCard,
          },
        ],
      },
    ],
    []
  );

  // Restore persisted collapse state
  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "true") {
        setCollapsed(true);
      }
    } catch {}
  }, []);

  // Automatically open the single Menu containing the current pathname
  useEffect(() => {
    let matchedKey: string | null = null;
    for (const group of navGroups) {
      for (const item of group.items) {
        if (item.children && matchesNavItem(pathname, item)) {
          matchedKey = item.key;
          break;
        }
      }
      if (matchedKey) break;
    }
    setOpenMenuKey(matchedKey);
    setFlyout(null);
    setTooltip(null);
    setMobileOpen(false);
  }, [pathname, navGroups]);

  // Listen to sidebar reset & mobile toggle events
  useEffect(() => {
    const handleReset = () => {
      setOpenMenuKey(null);
      setFlyout(null);
    };
    const handleMobileToggle = () => {
      setMobileOpen((prev) => !prev);
    };
    window.addEventListener("sanad_sidebar_reset", handleReset);
    window.addEventListener("mk_mobile_sidebar_toggle", handleMobileToggle);
    return () => {
      window.removeEventListener("sanad_sidebar_reset", handleReset);
      window.removeEventListener("mk_mobile_sidebar_toggle", handleMobileToggle);
    };
  }, []);

  // Close flyout on outside click or Escape
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        flyout &&
        flyoutRef.current &&
        !flyoutRef.current.contains(target) &&
        asideRef.current &&
        !asideRef.current.contains(target)
      ) {
        setFlyout(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (flyout) {
          const trigger = flyout.triggerEl;
          setFlyout(null);
          trigger?.focus();
        }
        if (mobileOpen) {
          setMobileOpen(false);
        }
        setTooltip(null);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [flyout, mobileOpen]);

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleFlyoutClose = () => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setFlyout(null);
    }, 160);
  };

  const openFlyoutForElement = useCallback(
    (item: NavItem, el: HTMLElement) => {
      clearCloseTimer();
      setTooltip(null);
      const rect = el.getBoundingClientRect();
      const estimatedHeight = 44 + (item.children?.length || 0) * 36 + 16;
      const maxTop = Math.max(12, window.innerHeight - estimatedHeight - 12);
      const clampedTop = Math.min(Math.max(12, rect.top), maxTop);

      setFlyout({
        item,
        top: clampedTop,
        right: isRtl ? window.innerWidth - rect.left + 6 : undefined,
        left: !isRtl ? rect.right + 6 : undefined,
        triggerEl: el,
      });
    },
    [isRtl]
  );

  const showTooltipForElement = useCallback(
    (label: string, el: HTMLElement) => {
      if (!collapsed) return;
      const rect = el.getBoundingClientRect();
      setTooltip({
        label,
        top: rect.top + rect.height / 2,
        right: isRtl ? window.innerWidth - rect.left + 8 : undefined,
        left: !isRtl ? rect.right + 8 : undefined,
      });
    },
    [collapsed, isRtl]
  );

  const toggleCollapsed = () => {
    setFlyout(null);
    setTooltip(null);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  // Strict single-open accordion
  const toggleMenu = (key: string) => {
    setOpenMenuKey((prev) => (prev === key ? null : key));
  };

  // Keyboard navigation across sidebar items (ArrowUp / ArrowDown)
  const handleSidebarKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const container = asideRef.current;
    if (!container) return;
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'a[href]:not([tabindex="-1"]), button:not(:disabled):not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);

    const idx = focusables.indexOf(document.activeElement as HTMLElement);
    if (idx === -1) return;
    e.preventDefault();
    const nextIdx =
      e.key === "ArrowDown"
        ? (idx + 1) % focusables.length
        : (idx - 1 + focusables.length) % focusables.length;
    focusables[nextIdx]?.focus();
  };

  // Keyboard navigation inside collapsed flyout
  const handleFlyoutKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const container = flyoutRef.current;
    if (!container) return;
    const links = Array.from(container.querySelectorAll<HTMLElement>("a[href]"));
    if (links.length === 0) return;
    e.preventDefault();
    const idx = links.indexOf(document.activeElement as HTMLElement);
    const nextIdx =
      idx === -1
        ? 0
        : e.key === "ArrowDown"
        ? (idx + 1) % links.length
        : (idx - 1 + links.length) % links.length;
    links[nextIdx]?.focus();
  };

  const isCollapsedVisual = collapsed && !mobileOpen;

  const isDashboardActive = pathname === "/";
  const isSuperAdminActive = pathname === "/super-admin" || pathname.startsWith("/super-admin/");
  const isSettingsActive = pathname === "/settings" || pathname.startsWith("/settings/");

  const sidebarContent = (
    <aside
      ref={asideRef}
      onKeyDown={handleSidebarKeyDown}
      aria-label={isAr ? "القائمة الرئيسية" : "Main navigation"}
      style={{
        width: isCollapsedVisual ? "var(--sidebar-collapsed)" : "var(--sidebar-expanded)",
      }}
      className={cn(
        "bg-[var(--bg-surface)] border-e border-[var(--border)] flex flex-col h-screen select-none shrink-0 transition-[width] duration-[180ms] ease-out",
        mobileOpen ? "w-[248px]" : ""
      )}
    >
      {/* ============================================================
          [PINNED TOP — never scrolls]
          1. Logo "مخالصة"
          2. "طي القائمة" button directly under the logo
          3. "الرئيسية" Link
         ============================================================ */}
      <div className="shrink-0 border-b border-[var(--border)]">
        {/* 1. Logo */}
        <div
          className={cn(
            "h-[var(--topbar-height)] flex items-center",
            isCollapsedVisual ? "justify-center px-2" : "justify-between px-4"
          )}
        >
          <Link
            href="/"
            title={isAr ? "مخالصة" : "Mokhalasa"}
            className="focus:outline-none focus-visible:shadow-[var(--focus-ring)] rounded-[var(--radius-sm)]"
          >
            <BrandLogo size="md" compact={isCollapsedVisual} />
          </Link>

          {mobileOpen && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label={isAr ? "إغلاق القائمة" : "Close menu"}
              className="md:hidden h-8 w-8 rounded-[var(--radius-md)] inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={18} weight="regular" />
            </button>
          )}
        </div>

        {/* 2. Collapse/Expand button + 3. Home Link */}
        <div className="px-2.5 pb-2.5 space-y-1">
          <button
            type="button"
            onClick={toggleCollapsed}
            onMouseEnter={(e) =>
              isCollapsedVisual &&
              showTooltipForElement(
                isAr ? "توسيع القائمة" : "Expand sidebar",
                e.currentTarget
              )
            }
            onMouseLeave={() => setTooltip(null)}
            onFocus={(e) =>
              isCollapsedVisual &&
              showTooltipForElement(
                isAr ? "توسيع القائمة" : "Expand sidebar",
                e.currentTarget
              )
            }
            onBlur={() => setTooltip(null)}
            aria-expanded={!isCollapsedVisual}
            aria-label={
              isCollapsedVisual
                ? isAr
                  ? "توسيع القائمة"
                  : "Expand sidebar"
                : isAr
                ? "طي القائمة"
                : "Collapse sidebar"
            }
            className={cn(
              "hidden md:flex w-full h-9 rounded-[var(--radius-md)] items-center gap-2.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors duration-[150ms] cursor-pointer focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
              isCollapsedVisual ? "justify-center px-0" : "px-2.5"
            )}
          >
            <SidebarSimple size={18} weight="regular" className="shrink-0" />
            {!isCollapsedVisual && (
              <span className="truncate">{isAr ? "طي القائمة" : "Collapse sidebar"}</span>
            )}
          </button>

          <Link
            href="/"
            onMouseEnter={(e) =>
              isCollapsedVisual &&
              showTooltipForElement(isAr ? "الرئيسية" : "Home", e.currentTarget)
            }
            onMouseLeave={() => setTooltip(null)}
            onFocus={(e) =>
              isCollapsedVisual &&
              showTooltipForElement(isAr ? "الرئيسية" : "Home", e.currentTarget)
            }
            onBlur={() => setTooltip(null)}
            aria-current={isDashboardActive ? "page" : undefined}
            className={cn(
              "relative h-9 w-full rounded-[var(--radius-md)] flex items-center gap-2.5 text-[13.5px] transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
              isCollapsedVisual ? "justify-center px-0" : "px-2.5",
              isDashboardActive
                ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-normal"
            )}
          >
            {isDashboardActive && <ActiveSlantedBar />}
            <SidebarIcon icon={SquaresFour} active={isDashboardActive} />
            {!isCollapsedVisual && (
              <span className="truncate">{isAr ? "الرئيسية" : "Home"}</span>
            )}
          </Link>
        </div>
      </div>

      {/* ============================================================
          [SCROLLABLE MIDDLE — ONLY this area scrolls]
         ============================================================ */}
      <nav
        onScroll={() => {
          if (flyout) setFlyout(null);
          if (tooltip) setTooltip(null);
        }}
        className="flex-1 overflow-y-auto px-2.5 pb-4 custom-scrollbar"
      >
        {navGroups.map((group, gIdx) => (
          <div key={group.key} className="space-y-0.5">
            {/* Group label (expanded) OR thin divider (collapsed) */}
            {isCollapsedVisual ? (
              gIdx > 0 && (
                <div
                  role="separator"
                  className="h-px bg-[var(--border)] my-2.5 mx-1.5"
                />
              )
            ) : (
              <div
                role="presentation"
                className={cn(
                  "px-2.5 pb-1.5 text-[12px] font-medium text-[var(--text-muted)] select-none pointer-events-none",
                  gIdx === 0 ? "pt-3" : "pt-5"
                )}
              >
                {isAr ? group.labelAr : group.labelEn}
              </div>
            )}

            {group.items.map((item) => {
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const isActive = matchesNavItem(pathname, item);
              const isOpen = openMenuKey === item.key;
              const label = isAr ? item.titleAr : item.titleEn;

              // ---------- COLLAPSED RAIL MODE (64px) ----------
              if (isCollapsedVisual) {
                if (hasChildren) {
                  const isFlyoutOpen = flyout?.item.key === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={isFlyoutOpen}
                      aria-label={label}
                      onMouseEnter={(e) => openFlyoutForElement(item, e.currentTarget)}
                      onMouseLeave={scheduleFlyoutClose}
                      onClick={(e) => {
                        if (isFlyoutOpen) {
                          setFlyout(null);
                        } else {
                          openFlyoutForElement(item, e.currentTarget);
                        }
                      }}
                      className={cn(
                        "relative h-9 w-full rounded-[var(--radius-md)] flex items-center justify-center transition-colors duration-[150ms] cursor-pointer focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                        isActive || isFlyoutOpen
                          ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      )}
                    >
                      {isActive && <ActiveSlantedBar />}
                      <SidebarIcon icon={item.icon} active={isActive || isFlyoutOpen} />
                    </button>
                  );
                }

                return (
                  <Link
                    key={item.key}
                    href={item.href || "/"}
                    aria-label={label}
                    aria-current={isActive ? "page" : undefined}
                    onMouseEnter={(e) => showTooltipForElement(label, e.currentTarget)}
                    onMouseLeave={() => setTooltip(null)}
                    onFocus={(e) => showTooltipForElement(label, e.currentTarget)}
                    onBlur={() => setTooltip(null)}
                    className={cn(
                      "relative h-9 w-full rounded-[var(--radius-md)] flex items-center justify-center transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                      isActive
                        ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {isActive && <ActiveSlantedBar />}
                    <SidebarIcon icon={item.icon} active={isActive} />
                  </Link>
                );
              }

              // ---------- EXPANDED MODE: MENU (Accordion) ----------
              if (hasChildren) {
                return (
                  <div key={item.key}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleMenu(item.key)}
                      className={cn(
                        "relative w-full h-9 px-2.5 rounded-[var(--radius-md)] flex items-center justify-between gap-2 text-[13.5px] transition-colors duration-[150ms] cursor-pointer focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                        isActive && !isOpen
                          ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                          : isActive
                          ? "text-[var(--brand)] font-medium hover:bg-[var(--bg-subtle)]"
                          : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-normal"
                      )}
                    >
                      {isActive && !isOpen && <ActiveSlantedBar />}
                      <span className="flex items-center gap-2.5 min-w-0">
                        <SidebarIcon icon={item.icon} active={isActive} />
                        <span className="truncate">{label}</span>
                      </span>
                      <CaretDown
                        size={14}
                        weight="regular"
                        className={cn(
                          "shrink-0 transition-transform duration-[160ms] ease-out",
                          isActive ? "text-[var(--brand)]" : "text-[var(--text-muted)]",
                          isOpen ? "rotate-180" : ""
                        )}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="py-0.5 space-y-0.5">
                            {item.children!.map((child) => {
                              const childActive = matchesSubItem(pathname, child);
                              return (
                                <Link
                                  key={child.href}
                                  href={child.href}
                                  aria-current={childActive ? "page" : undefined}
                                  className={cn(
                                    "relative h-[34px] ps-[28px] pe-2.5 rounded-[var(--radius-md)] flex items-center gap-2 text-[13px] transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                                    childActive
                                      ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-normal"
                                  )}
                                >
                                  {childActive && <ActiveSlantedBar />}
                                  {childActive && (
                                    <span
                                      aria-hidden="true"
                                      className="w-1.5 h-1.5 rounded-full bg-[var(--brand)] shrink-0"
                                    />
                                  )}
                                  <span className="truncate">
                                    {isAr ? child.titleAr : child.titleEn}
                                  </span>
                                </Link>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              }

              // ---------- EXPANDED MODE: DIRECT LINK ----------
              return (
                <Link
                  key={item.key}
                  href={item.href || "/"}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "relative h-9 px-2.5 rounded-[var(--radius-md)] flex items-center gap-2.5 text-[13.5px] transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                    isActive
                      ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-normal"
                  )}
                >
                  {isActive && <ActiveSlantedBar />}
                  <SidebarIcon icon={item.icon} active={isActive} />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* ============================================================
          [PINNED BOTTOM — never scrolls, 1px top border]
          - إدارة المنصة (super-admin ONLY)
          - الإعدادات العامة
         ============================================================ */}
      <div className="p-2.5 border-t border-[var(--border)] space-y-0.5 shrink-0">
        {isSuperAdmin && (
          <Link
            href="/super-admin"
            aria-label={isAr ? "إدارة المنصة" : "Platform Admin"}
            aria-current={isSuperAdminActive ? "page" : undefined}
            onMouseEnter={(e) =>
              isCollapsedVisual &&
              showTooltipForElement(
                isAr ? "إدارة المنصة" : "Platform Admin",
                e.currentTarget
              )
            }
            onMouseLeave={() => setTooltip(null)}
            onFocus={(e) =>
              isCollapsedVisual &&
              showTooltipForElement(
                isAr ? "إدارة المنصة" : "Platform Admin",
                e.currentTarget
              )
            }
            onBlur={() => setTooltip(null)}
            className={cn(
              "relative h-9 w-full rounded-[var(--radius-md)] flex items-center gap-2.5 text-[13.5px] transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
              isCollapsedVisual ? "justify-center px-0" : "px-2.5",
              isSuperAdminActive
                ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-normal"
            )}
          >
            {isSuperAdminActive && <ActiveSlantedBar />}
            <SidebarIcon icon={SlidersHorizontal} active={isSuperAdminActive} />
            {!isCollapsedVisual && (
              <span className="truncate">{isAr ? "إدارة المنصة" : "Platform Admin"}</span>
            )}
          </Link>
        )}

        <Link
          href="/settings"
          aria-label={isAr ? "الإعدادات العامة" : "General Settings"}
          aria-current={isSettingsActive ? "page" : undefined}
          onMouseEnter={(e) =>
            isCollapsedVisual &&
            showTooltipForElement(
              isAr ? "الإعدادات العامة" : "General Settings",
              e.currentTarget
            )
          }
          onMouseLeave={() => setTooltip(null)}
          onFocus={(e) =>
            isCollapsedVisual &&
            showTooltipForElement(
              isAr ? "الإعدادات العامة" : "General Settings",
              e.currentTarget
            )
          }
          onBlur={() => setTooltip(null)}
          className={cn(
            "relative h-9 w-full rounded-[var(--radius-md)] flex items-center gap-2.5 text-[13.5px] transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
            isCollapsedVisual ? "justify-center px-0" : "px-2.5",
            isSettingsActive
              ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
              : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-normal"
          )}
        >
          {isSettingsActive && <ActiveSlantedBar />}
          <SidebarIcon icon={GearSix} active={isSettingsActive} />
          {!isCollapsedVisual && (
            <span className="truncate">{isAr ? "الإعدادات العامة" : "General Settings"}</span>
          )}
        </Link>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop & Tablet inline sidebar */}
      <div className="hidden md:block shrink-0">{sidebarContent}</div>

      {/* Mobile (<768px) slide-over drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-[var(--bg-overlay)]"
            />
            <motion.div
              initial={{ x: isRtl ? "100%" : "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? "100%" : "-100%" }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 h-full"
            >
              {sidebarContent}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Collapsed mode: Floating Tooltip for direct Links */}
      {isCollapsedVisual && tooltip && !flyout && (
        <div
          role="tooltip"
          style={{
            position: "fixed",
            top: tooltip.top,
            left: tooltip.left,
            right: tooltip.right,
            transform: "translateY(-50%)",
          }}
          className="z-50 pointer-events-none px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-pop)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap"
        >
          {tooltip.label}
        </div>
      )}

      {/* Collapsed mode: Flyout Panel for Menus */}
      <AnimatePresence>
        {isCollapsedVisual && flyout && flyout.item.children && (
          <motion.div
            ref={flyoutRef}
            role="menu"
            aria-label={isAr ? flyout.item.titleAr : flyout.item.titleEn}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleFlyoutClose}
            onKeyDown={handleFlyoutKeyDown}
            initial={{ opacity: 0, x: isRtl ? 6 : -6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: isRtl ? 4 : -4 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: "fixed",
              top: flyout.top,
              left: flyout.left,
              right: flyout.right,
            }}
            className="z-50 min-w-[216px] max-w-[260px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-pop)] py-1.5"
          >
            <div className="px-3 py-2 border-b border-[var(--border)] flex items-center gap-2">
              <SidebarIcon
                icon={flyout.item.icon}
                active={matchesNavItem(pathname, flyout.item)}
              />
              <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                {isAr ? flyout.item.titleAr : flyout.item.titleEn}
              </span>
            </div>

            <div className="p-1.5 space-y-0.5">
              {flyout.item.children.map((child) => {
                const childActive = matchesSubItem(pathname, child);
                return (
                  <Link
                    key={child.href}
                    href={child.href}
                    role="menuitem"
                    onClick={() => setFlyout(null)}
                    className={cn(
                      "h-[34px] px-2.5 rounded-[var(--radius-md)] flex items-center gap-2 text-[13px] transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                      childActive
                        ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {childActive && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-[var(--brand)] shrink-0"
                      />
                    )}
                    <span className="truncate">
                      {isAr ? child.titleAr : child.titleEn}
                    </span>
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
