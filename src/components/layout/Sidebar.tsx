"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useERP } from "@/context/erp-context";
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
  const { locale, organization, currentUser } = useERP();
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
      titleAr: "الإعدادات العامة",
      titleEn: "Settings",
      href: "/settings",
      icon: Settings,
    },
    ...(currentUser?.role === "super_admin"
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
      <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-800">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-emerald-900/30">
          س
        </div>
        <div className="flex flex-col min-w-0">
          <span className="font-bold text-white text-base truncate tracking-tight">
            {isAr ? "سَنَد ERP" : "SANAD ERP"}
          </span>
          <span className="text-xs text-slate-400 truncate">
            {isAr ? organization.nameAr : organization.nameEn}
          </span>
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
                    className={"w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold transition-all " + (
                      isActive
                        ? "bg-sky-500/15 text-sky-200 border-r-2 border-sky-400 shadow-sm shadow-sky-950/50"
                        : "text-sky-300/90 hover:bg-sky-500/10 hover:text-sky-100"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={"w-5 h-5 " + (isActive ? "text-sky-300" : "text-sky-400/80")} />
                      <span>{isAr ? item.titleAr : item.titleEn}</span>
                    </div>
                    <ChevronDown
                      className={"w-4 h-4 text-sky-400/70 transition-transform duration-200 " + (
                        isOpen ? "transform rotate-180" : ""
                      )}
                    />
                  </button>

                  {isOpen && (
                    <div className="mt-1 mr-4 pl-2 space-y-1 border-r-2 border-amber-500/20">
                      {item.children.map((child, cIdx) => {
                        const isChildActive = pathname === child.href;
                        return (
                          <Link
                            key={cIdx}
                            href={child.href}
                            className={"block px-3 py-1.5 rounded-lg text-xs font-medium transition-all " + (
                              isChildActive
                                ? "bg-yellow-500/15 text-yellow-300 font-bold border-r-2 border-yellow-400 shadow-sm"
                                : "text-amber-200/80 hover:text-amber-100 hover:bg-yellow-500/10"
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
                  className={"flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold transition-all " + (
                    isActive
                      ? "bg-sky-500/20 text-sky-200 border-r-2 border-sky-400 shadow-sm shadow-sky-950/50"
                      : "text-sky-300/90 hover:bg-sky-500/10 hover:text-sky-100"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={"w-5 h-5 " + (isActive ? "text-sky-300" : "text-sky-400/80")} />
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
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-500 text-white rounded-xl font-bold text-sm shadow-lg shadow-emerald-900/40 hover:opacity-95 transition-opacity"
        >
          <MonitorPlay className="w-4 h-4" />
          <span>{isAr ? "نقطة البيع (POS السريع)" : "POS Terminal"}</span>
        </Link>
      </div>
    </aside>
  );
}
