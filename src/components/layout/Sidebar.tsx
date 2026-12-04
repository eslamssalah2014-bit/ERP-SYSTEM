"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
import {
  LayoutDashboard, Package, Warehouse, FileSpreadsheet, ShoppingCart,
  ShoppingBag, Users, Truck, Wallet, CheckSquare, BookOpen,
  FileText, BarChart3, ShieldCheck, Settings, MonitorPlay, ChevronDown,
  Layers, CircleDollarSign, ArrowLeftRight, Landmark, Receipt, CreditCard,
  Building2
} from "lucide-react";

interface NavItem {
  titleAr: string;
  titleEn: string;
  href: string;
  icon: React.ElementType;
  badge?: string | number;
  children?: { titleAr: string; titleEn: string; href: string }[];
}

export default function Sidebar() {
  const pathname = usePathname();
  const { locale, organization, isPlatformAdmin, isLoadingData } = useERP();
  const isAr = locale === "ar";
  // Requirement 13: Default collapsed state on login/app open
  const [openSections, setOpenSections] = useState<{ [key: string]: boolean }>({});

  useEffect(() => {
    const handleReset = () => {
      setOpenSections({});
    };
    window.addEventListener("sanad_sidebar_reset", handleReset);
    return () => window.removeEventListener("sanad_sidebar_reset", handleReset);
  }, []);

  const toggleSection = (sec: string) => {
    setOpenSections(prev => ({ ...prev, [sec]: !prev[sec] }));
  };

  const navItems: NavItem[] = [
    {
      titleAr: "لوحة المؤشرات",
      titleEn: "Dashboard",
      href: "/",
      icon: LayoutDashboard,
    },
    {
      titleAr: "المخزون والمستودعات",
      titleEn: "Inventory",
      href: "/inventory",
      icon: Package,
      children: [
        { titleAr: "المنتجات والأصناف", titleEn: "Products & Items", href: "/inventory" },
        { titleAr: "المستودعات والفروع", titleEn: "Warehouses", href: "/inventory/warehouses" },
        { titleAr: "كارت الصنف (Kardex)", titleEn: "Stock Card (Kardex)", href: "/inventory/kardex" },
      ]
    },
    {
      titleAr: "المبيعات والعملاء",
      titleEn: "Sales & CRM",
      href: "/sales",
      icon: ShoppingCart,
      children: [
        { titleAr: "فواتير المبيعات الضريبية", titleEn: "Sales Invoices", href: "/sales" },
        { titleAr: "عروض الأسعار (Quotations)", titleEn: "Sales Quotations", href: "/sales/quotations" },
        { titleAr: "مرتجعات المبيعات (إشعار دائن)", titleEn: "Sales Returns", href: "/sales/returns" },
        { titleAr: "نقطة البيع السريعة (POS)", titleEn: "POS Terminal", href: "/pos" },
        { titleAr: "سجل العملاء", titleEn: "Customers Directory", href: "/customers" },
        { titleAr: "تقارير المبيعات", titleEn: "Sales Reports", href: "/sales/reports" },
      ]
    },
    {
      titleAr: "المشتريات والموردين",
      titleEn: "Purchasing & AP",
      href: "/purchases",
      icon: ShoppingBag,
      children: [
        { titleAr: "فواتير المشتريات", titleEn: "Purchase Invoices", href: "/purchases" },
        { titleAr: "أوامر الشراء (Purchase Orders)", titleEn: "Purchase Orders", href: "/purchases/orders" },
        { titleAr: "مرتجعات المشتريات (إشعار مدين)", titleEn: "Purchase Returns", href: "/purchases/returns" },
        { titleAr: "سجل الموردين", titleEn: "Suppliers Directory", href: "/suppliers" },
        { titleAr: "تقارير المشتريات", titleEn: "Purchase Reports", href: "/purchases/reports" },
      ]
    },
    {
      titleAr: "الخزينة النقدية",
      titleEn: "Treasury & Cash",
      href: "/treasury",
      icon: Wallet,
      children: [
        { titleAr: "سند قبض نقدي", titleEn: "Cash Receipt Voucher", href: "/treasury/receipts" },
        { titleAr: "سند صرف نقدي", titleEn: "Cash Payment Voucher", href: "/treasury/payments" },
        { titleAr: "سجل السندات", titleEn: "Vouchers Register", href: "/treasury/vouchers" },
        { titleAr: "كشف حساب الخزينة", titleEn: "Treasury Statement", href: "/treasury/statement" },
        { titleAr: "إدارة الخزائن النقدية", titleEn: "Treasuries Directory", href: "/treasury" },
      ]
    },
    {
      titleAr: "الشيكات والبنوك",
      titleEn: "Banks & Checks",
      href: "/checks",
      icon: Landmark,
      children: [
        { titleAr: "سند استلام أ.ق", titleEn: "Receivable Notes Voucher", href: "/checks/receivable" },
        { titleAr: "سند صرف أ.د", titleEn: "Payable Notes Voucher", href: "/checks/payable" },
        { titleAr: "حركة وحالات الشيكات", titleEn: "Check Status Manager", href: "/checks/status" },
        { titleAr: "تقارير الشيكات والبنوك", titleEn: "Cheques & Banks Reports", href: "/checks/reports" },
      ]
    },
    {
      titleAr: "الأصول والإهلاكات",
      titleEn: "Fixed Assets & Depreciation",
      href: "/accounting/fixed-assets",
      icon: Building2,
      children: [
        { titleAr: "سجل الأصول الثابتة", titleEn: "Fixed Assets Register", href: "/accounting/fixed-assets" },
        { titleAr: "الإهلاكات", titleEn: "Depreciation Module", href: "/accounting/depreciation" },
      ]
    },
    {
      titleAr: "الحسابات العامة",
      titleEn: "General Accounting",
      href: "/accounting/coa",
      icon: BookOpen,
      children: [
        { titleAr: "شجرة الحسابات", titleEn: "Chart of Accounts", href: "/accounting/coa" },
        { titleAr: "القيد الافتتاحي (قيد أول المدة)", titleEn: "Opening Entry", href: "/accounting/opening-balance" },
        { titleAr: "القيود اليومية", titleEn: "Journal Entries", href: "/accounting/journal" },
        { titleAr: "دفتر الأستاذ العام", titleEn: "General Ledger", href: "/accounting/ledger" },
        { titleAr: "ميزان المراجعة", titleEn: "Trial Balance", href: "/accounting/trial-balance" },
        { titleAr: "قائمة الدخل (الأرباح والخسائر)", titleEn: "Income Statement", href: "/accounting/income-statement" },
        { titleAr: "الميزانية العمومية", titleEn: "Balance Sheet", href: "/accounting/balance-sheet" },
      ]
    },
    {
      titleAr: "مراكز التكلفة",
      titleEn: "Cost Centers",
      href: "/cost-centers",
      icon: Layers,
      children: [
        { titleAr: "دليل وهيكل مراكز التكلفة", titleEn: "Cost Centers Directory", href: "/cost-centers" },
        { titleAr: "تقرير حركة مراكز التكلفة", titleEn: "Cost Center Movement Report", href: "/cost-centers/report" },
      ]
    },
    {
      titleAr: "التقارير التحليلية",
      titleEn: "Reports & Analytics",
      href: "/reports",
      icon: BarChart3,
    },
    {
      titleAr: "سجل التدقيق والرقابة",
      titleEn: "Audit Trail",
      href: "/audit",
      icon: ShieldCheck,
    },
    {
      titleAr: "الاشتراك والباقات",
      titleEn: "Subscription & Plans",
      href: "/subscription",
      icon: CreditCard,
    },
    {
      titleAr: "الإعدادات العامة",
      titleEn: "Settings",
      href: "/settings",
      icon: Settings,
    },
    ...(isPlatformAdmin
      ? [
          {
            titleAr: "إدارة المنصة السحابية (SaaS)",
            titleEn: "SaaS Control Plane",
            href: "/super-admin",
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  return (
    <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col h-screen select-none shrink-0 transition-all">
      <div className="px-4 py-3 flex flex-col items-stretch gap-2.5 border-b border-slate-800">
        <div className="flex items-center justify-center">
          <BrandLogo size="sm" />
        </div>
        <div
          className="sidebar-company-badge flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700/70 shadow-sm"
          title={(isAr ? organization.nameAr : organization.nameEn) || ""}
        >
          <div className="w-6 h-6 rounded-lg bg-[#6C00FF]/15 border border-[#6C00FF]/30 flex items-center justify-center shrink-0">
            <Building2 className="w-3.5 h-3.5 text-violet-400" />
          </div>
          {organization.nameAr || organization.nameEn ? (
            <span className="text-xs font-bold text-white truncate flex-1">
              {isAr ? organization.nameAr : organization.nameEn}
            </span>
          ) : (
            <span className={"h-3.5 flex-1 rounded bg-slate-700/60 " + (isLoadingData ? "animate-pulse" : "")} />
          )}
          <span className={"w-2 h-2 rounded-full shrink-0 " + (organization.id ? "bg-emerald-400" : "bg-amber-400 animate-pulse")} />
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5 custom-scrollbar">
        {navItems.map((item, index) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || (Boolean(item.children) && (item.children?.some(c => pathname === c.href) || false));
          const hasChildren = Boolean(item.children && item.children.length > 0);
          const sectionKey = item.titleEn.toLowerCase().replace(/[^a-z0-9]/g, "_") || item.href;
          const isOpen = openSections[sectionKey] ?? false;

          return (
            <div key={index} className="space-y-1">
              {hasChildren && item.children ? (
                <div>
                  <button
                    onClick={() => toggleSection(sectionKey)}
                    className={"sidebar-nav-item w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer " + (
                      isActive
                        ? "sidebar-nav-active bg-[#6C00FF]/20 text-violet-200 border-r-2 border-[#7C22FF] shadow-sm shadow-[#6C00FF]/20"
                        : "text-slate-200 hover:bg-[#6C00FF]/12 hover:text-white"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={"w-5 h-5 " + (isActive ? "text-violet-300" : "text-violet-400/85")} />
                      <span>{isAr ? item.titleAr : item.titleEn}</span>
                    </div>
                    <ChevronDown
                      className={"w-4 h-4 text-violet-400/75 transition-transform duration-200 " + (
                        isOpen ? "transform rotate-180" : ""
                      )}
                    />
                  </button>

                  {isOpen && (
                    <div className="mt-1 mr-4 pl-2 space-y-1 border-r-2 border-[#6C00FF]/30">
                      {item.children.map((child, cIdx) => {
                        const isChildActive = pathname === child.href;
                        return (
                          <Link
                            key={cIdx}
                            href={child.href}
                            className={"sidebar-sub-item block px-3 py-1.5 rounded-lg text-xs font-medium transition-all " + (
                              isChildActive
                                ? "sidebar-sub-active bg-[#6C00FF]/20 text-violet-200 font-bold border-r-2 border-[#8B3DFF] shadow-sm"
                                : "text-slate-300 hover:text-white hover:bg-[#6C00FF]/10"
                            )}
                          >
                            {isAr ? child.titleAr : child.titleEn}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href={item.href}
                  className={"sidebar-nav-item flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold transition-all " + (
                    isActive
                      ? "sidebar-nav-active bg-[#6C00FF]/20 text-violet-200 border-r-2 border-[#7C22FF] shadow-sm shadow-[#6C00FF]/20"
                      : "text-slate-200 hover:bg-[#6C00FF]/12 hover:text-white"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={"w-5 h-5 " + (isActive ? "text-violet-300" : "text-violet-400/85")} />
                    <span>{isAr ? item.titleAr : item.titleEn}</span>
                  </div>
                  {item.badge && (
                    <span className="px-1.5 py-0.5 text-xs bg-red-500 text-white rounded-full">
                      {item.badge}
                    </span>
                  )}
                </Link>
              )}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800">
        <Link
          href="/pos"
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#6C00FF] hover:bg-[#5B00D9] text-white rounded-xl font-bold text-sm shadow-lg shadow-[#6C00FF]/30 transition-all"
        >
          <MonitorPlay className="w-4 h-4" />
          <span>{isAr ? "نقطة البيع (POS السريع)" : "POS Terminal"}</span>
        </Link>
      </div>
    </aside>
  );
}
