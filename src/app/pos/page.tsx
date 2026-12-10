"use client";

import React, { useState } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency } from "@/lib/utils";
import { PaymentSplitLine, PosPaymentMethod, Product } from "@/types/erp";
import ZatcaInvoiceModal from "@/components/ui/ZatcaInvoiceModal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  MagnifyingGlass as Search,
  ShoppingCart,
  Trash as Trash2,
  Plus,
  Minus,
  CreditCard,
  Money as Banknote,
  CheckCircle as CheckCircle2,
  User,
  ArrowRight,
  Printer,
  Sparkle as Sparkles,
  CircleNotch as Loader2,
} from "@phosphor-icons/react";
import confetti from "canvas-confetti";

interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  taxRate: number;
}

export default function PosTerminal() {
  const {
    products, categories, customers, warehouses, treasuryAccounts, users, createSalesInvoice,
    posShifts, openPosShift, closePosShift,
    organization, activeBranchId, currentUser, locale, showToast, isLoadingData
  } = useERP();
  const activeShift = posShifts.find((s) => s.status === "open") || null;
  const [shiftBusy, setShiftBusy] = useState(false);

  const isAr = locale === "ar";
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("walk_in_cash");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>("cash");

  const cashTreasuries = treasuryAccounts.filter((t) => t.type === "cash_box" || (t.type as string) === "cash");
  const bankTreasuries = treasuryAccounts.filter((t) => t.type === "bank_account" || (t.type as string) === "bank");
  const [selectedCashTreasuryId, setSelectedCashTreasuryId] = useState<string>("");
  const [selectedCardTreasuryId, setSelectedCardTreasuryId] = useState<string>("");
  const [splitCashAmount, setSplitCashAmount] = useState<number>(0);
  const [splitCardAmount, setSplitCardAmount] = useState<number>(0);
  const [splitCreditAmount, setSplitCreditAmount] = useState<number>(0);

  const effectiveCashTreasuryId =
    selectedCashTreasuryId ||
    cashTreasuries.find((t) => t.isDefault)?.id ||
    cashTreasuries[0]?.id ||
    treasuryAccounts[0]?.id ||
    "";
  const effectiveCardTreasuryId =
    selectedCardTreasuryId ||
    bankTreasuries.find((t) => t.isDefault)?.id ||
    bankTreasuries[0]?.id ||
    treasuryAccounts[0]?.id ||
    "";

  const [lastIssuedInvoice, setLastIssuedInvoice] = useState<any>(null);
  const [showZatcaModal, setShowZatcaModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filter products
  const filteredProducts = products.filter(p => {
    if (selectedCategory !== "all" && p.categoryId !== selectedCategory) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (p.nameAr || "").includes(q) || (p.nameEn || "").toLowerCase().includes(q) || (p.barcode || "").includes(q) || (p.sku || "").toLowerCase().includes(q);
    }
    return true;
  });

  // Cart operations
  const addToCart = (product: Product) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, {
        product,
        quantity: 1,
        unitPrice: product.sellingPrice,
        taxRate: Number(product.taxRate) > 0 ? Number(product.taxRate) : (organization.defaultVatRate ?? 14),
      }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const newQty = item.quantity + delta;
        return newQty > 0 ? { ...item, quantity: newQty } : null;
      }
      return item;
    }).filter(Boolean) as CartItem[]);
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const clearCart = () => setCart([]);

  // Calculations
  const subtotal = cart.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
  const discountTotal = (subtotal * discountPercent) / 100;
  const taxableAmount = subtotal - discountTotal;
  const taxTotal = (taxableAmount * organization.defaultVatRate) / 100;
  const grandTotal = taxableAmount + taxTotal;

  // Complete Checkout
  const handleCheckout = async () => {
    if (cart.length === 0 || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const defaultWarehouseId = warehouses[0]?.id || "";
      const posWalkIn = customers.find(c => c.code === "CUST-POS" || c.code === "CUST-POS-CASH");
      const fallbackCustomer = posWalkIn || {
        id: "",
        nameAr: isAr ? "عميل نقدي عام (نقاط البيع)" : "Walk-in Cash Customer",
        nameEn: "Walk-in Cash Customer",
        taxNumber: "",
      };
      const customer = selectedCustomerId && selectedCustomerId !== "walk_in_cash"
        ? (customers.find(c => c.id === selectedCustomerId) || fallbackCustomer)
        : fallbackCustomer;
      const invoiceNumber = "";

      const defaultRate = organization.defaultVatRate ?? 14;
      const invoiceItems = cart.map((item, idx) => {
        const rate = Number(item.taxRate) > 0 ? Number(item.taxRate) : defaultRate;
        const lineSub = item.unitPrice * item.quantity;
        const taxAmt = (lineSub * rate) / 100;
        return {
          id: "pos_item_" + idx,
          productId: item.product.id,
          productName: item.product.nameAr,
          warehouseId: defaultWarehouseId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          costPrice: item.product.costPrice,
          discountPercent: 0,
          discountAmount: 0,
          taxRate: rate,
          taxAmount: taxAmt,
          total: lineSub + taxAmt,
        };
      });

      let paidAmount = grandTotal;
      let dueAmount = 0;
      let effectiveStatus: "paid" | "partially_paid" | "unpaid" = "paid";
      let paymentSplits: PaymentSplitLine[] | undefined;

      if (paymentMethod === "credit") {
        paidAmount = 0;
        dueAmount = grandTotal;
        effectiveStatus = "unpaid";
        paymentSplits = [{ method: "credit", amount: grandTotal }];
      } else if (paymentMethod === "cash") {
        paymentSplits = [{ method: "cash", amount: grandTotal, treasuryAccountId: effectiveCashTreasuryId || undefined }];
      } else if (paymentMethod === "card") {
        paymentSplits = [{ method: "card", amount: grandTotal, treasuryAccountId: effectiveCardTreasuryId || undefined }];
      } else if (paymentMethod === "split") {
        const sCash = Math.max(0, Number(splitCashAmount) || 0);
        const sCard = Math.max(0, Number(splitCardAmount) || 0);
        const sCredit = Math.max(0, Number(splitCreditAmount) || 0);
        if (Math.abs(sCash + sCard + sCredit - grandTotal) > 0.05) {
          showToast(
            isAr
              ? "مجموع الدفع المقسم (نقدي + بطاقة + آجل) يجب أن يساوي الإجمالي النهائي."
              : "Split payment amounts must sum to grand total.",
            "error"
          );
          setIsSubmitting(false);
          return;
        }
        paymentSplits = [
          ...(sCash > 0 ? [{ method: "cash" as const, amount: sCash, treasuryAccountId: effectiveCashTreasuryId || undefined }] : []),
          ...(sCard > 0 ? [{ method: "card" as const, amount: sCard, treasuryAccountId: effectiveCardTreasuryId || undefined }] : []),
          ...(sCredit > 0 ? [{ method: "credit" as const, amount: sCredit }] : []),
        ];
        paidAmount = sCash + sCard;
        dueAmount = sCredit;
        effectiveStatus = dueAmount <= 0.01 ? "paid" : paidAmount > 0 ? "partially_paid" : "unpaid";
      }

      const created = await createSalesInvoice({
        organizationId: organization.id,
        branchId: activeBranchId,
        posShiftId: activeShift?.id,
        invoiceNumber,
        source: "pos",
        date: new Date().toISOString().split("T")[0],
        dueDate: new Date().toISOString().split("T")[0],
        customerId: customer.id,
        customerName: customer.nameAr,
        customerTaxNumber: customer.taxNumber,
        salesRepId: users.some((u) => u.id === currentUser.id) ? currentUser.id : undefined,
        salesRepName: currentUser.name,
        warehouseId: defaultWarehouseId,
        status: effectiveStatus,
        paymentMethod,
        treasuryAccountId: paymentMethod === "card" ? effectiveCardTreasuryId : effectiveCashTreasuryId,
        paymentSplits,
        items: invoiceItems,
        subtotal,
        discountTotal,
        taxTotal,
        grandTotal,
        paidAmount,
        dueAmount,
        notes: "نقطة بيع كاشير سريعة (POS)",
        createdBy: currentUser.name,
      });

      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
      setLastIssuedInvoice(created);
      setShowZatcaModal(true);
      clearCart();
    } catch (err: any) {
      console.error("POS Checkout error:", err);
      showToast(err?.message || (isAr ? "فشل إتمام عملية البيع" : "Checkout failed"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={6} summaryCards={0} isAr={isAr} />;
  }

  return (
    <div className="h-[calc(100vh-6.5rem)] flex flex-col lg:flex-row gap-4">
      {/* Left Product Catalog Section */}
      <div className="flex-1 flex flex-col bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 overflow-hidden">
        {/* Active POS Shift Status Banner */}
        <div className={`mb-3 px-3 py-2 rounded-[var(--radius-md)] border flex flex-wrap items-center justify-between gap-2 text-xs ${activeShift
          ? "bg-[var(--positive-subtle)] border-[var(--border-strong)] text-[var(--positive)]"
          : "bg-[var(--warning-subtle)] border-[var(--border-strong)] text-[var(--warning)]"
          }`}>
          <div className="font-semibold">
            {activeShift
              ? (isAr ? `الوردية مفتوحة (${activeShift.user_name || currentUser.name})` : `Shift Open (${activeShift.user_name || currentUser.name})`)
              : (isAr ? "لا توجد وردية كاشير مفتوحة — افتح وردية للبدء بالبيع" : "No open POS shift — open a shift to sell")}
          </div>
          {activeShift ? (
            <button
              type="button"
              disabled={shiftBusy}
              onClick={async () => {
                setShiftBusy(true);
                try {
                  await closePosShift({ shiftId: activeShift.id });
                } finally {
                  setShiftBusy(false);
                }
              }}
              className="px-3 py-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
            >
              {isAr ? "إغلاق الوردية" : "Close Shift"}
            </button>
          ) : (
            <button
              type="button"
              disabled={shiftBusy}
              onClick={async () => {
                setShiftBusy(true);
                try {
                  await openPosShift({ treasuryAccountId: effectiveCashTreasuryId, openingBalance: 0 });
                } finally {
                  setShiftBusy(false);
                }
              }}
              className="px-3 py-1 rounded-[var(--radius-sm)] bg-[var(--brand)] text-[var(--brand-on)] font-semibold hover:bg-[var(--brand-hover)] cursor-pointer disabled:opacity-50"
            >
              {isAr ? "فتح وردية كاشير" : "Open POS Shift"}
            </button>
          )}
        </div>

        {/* Search & Category Tabs */}
        <div className="space-y-3 mb-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={isAr ? "بحث سريع بالاسم، الباركود، أو الـ SKU..." : "Quick search by name, barcode, or SKU..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] pr-10 pl-4 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--brand)] transition-all font-medium shadow-inner"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scrollbar text-xs font-bold">
            <button
              onClick={() => setSelectedCategory("all")}
              className={"px-3 py-1.5 rounded-[var(--radius-sm)] whitespace-nowrap transition-all " + (
                selectedCategory === "all" ? "bg-[var(--brand)] text-[var(--brand-on)] " : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {isAr ? "جميع الأصناف" : "All Products"} ({products.length})
            </button>
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={"px-3 py-1.5 rounded-[var(--radius-sm)] whitespace-nowrap transition-all " + (
                  selectedCategory === cat.id ? "bg-[var(--brand)] text-[var(--brand-on)] " : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {isAr ? cat.nameAr : cat.nameEn}
              </button>
            ))}
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 pr-1 custom-scrollbar">
          {filteredProducts.length === 0 ? (
            <div className="col-span-full h-full flex flex-col items-center justify-center text-center text-[var(--text-secondary)] py-16">
              <Search className="w-10 h-10 mb-2 stroke-[1.5] text-[var(--text-secondary)]" />
              <span className="text-sm font-semibold text-[var(--text-secondary)]">
                {products.length === 0
                  ? (isAr ? "لا توجد أصناف في الكتالوج بعد" : "No products in catalog yet")
                  : (isAr ? "لا توجد نتائج مطابقة لبحثك" : "No matching products found")}
              </span>
              {products.length === 0 && (
                <a href="/inventory" className="mt-3 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] font-bold text-xs">
                  {isAr ? "إضافة أصناف جديدة" : "Add New Products"}
                </a>
              )}
            </div>
          ) : (
            filteredProducts.map(prod => {
              const totalStock = Object.values(prod.warehouseStock || {}).reduce((a, b) => a + b, 0);
              return (
                <div
                  key={prod.id}
                  onClick={() => addToCart(prod)}
                  className="bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[var(--radius-md)] p-3 flex flex-col justify-between cursor-pointer transition-all active:scale-95 group"
                >
                  <div>
                    <div className="flex justify-between items-start">
                      <span className="text-[10px] font-mono font-bold text-[var(--text-secondary)] bg-[var(--bg-surface)] px-1.5 py-0.5 rounded">
                        {prod.sku}
                      </span>
                      <span className={"text-[10px] font-bold px-1.5 py-0.5 rounded " + (
                        totalStock > prod.minStockLevel ? "bg-[var(--positive-subtle)] text-[var(--positive)]" : "bg-[var(--negative-subtle)] text-[var(--negative)]"
                      )}>
                        {totalStock} {isAr ? "قطعة" : "pcs"}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-[var(--text-primary)] mt-2 line-clamp-2 group-hover:text-[var(--positive)] transition-colors">
                      {isAr ? prod.nameAr : prod.nameEn}
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between mt-3 pt-2 border-t border-[var(--border)]">
                    <div className="text-sm font-black text-[var(--positive)] font-mono">
                      {formatCurrency(prod.sellingPrice, organization.currency, locale)}
                    </div>
                    <button className="p-1 rounded-lg bg-[var(--positive-subtle)] text-[var(--positive)] group-hover:bg-[var(--brand-hover)] group-hover:text-[var(--text-primary)] transition-all">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Cart & Checkout Drawer */}
      <div className="w-full lg:w-96 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 flex flex-col justify-between">
        {/* Cart Header & Customer Selection */}
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-[var(--positive)]" />
              <span className="font-bold text-[var(--text-primary)] text-sm">
                {isAr ? "سلة المبيعات" : "Sales Cart"} ({cart.length})
              </span>
            </div>
            {cart.length > 0 && (
              <button
                onClick={clearCart}
                className="text-[11px] text-[var(--negative)] hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>{isAr ? "تفريغ السلة" : "Clear"}</span>
              </button>
            )}
          </div>

          {/* Customer Dropdown */}
          <div className="mt-3">
            <label className="text-[11px] font-bold text-[var(--text-secondary)] block mb-1">
              {isAr ? "العميل المستفيد:" : "Customer:"}
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="walk_in_cash">{isAr ? "عميل نقدي عام (نقاط البيع)" : "Walk-in Cash Customer"}</option>
              {customers.map(c => (
                <option key={c.id} value={c.id}>
                  {c.nameAr} ({c.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto my-3 space-y-2 max-h-56 custom-scrollbar pr-1">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-[var(--text-secondary)] py-12">
              <ShoppingCart className="w-10 h-10 mb-2 stroke-[1.5] text-[var(--text-secondary)]" />
              <span className="text-xs">{isAr ? "سلة المشتريات فارغة" : "Cart is empty"}</span>
              <span className="text-[10px] text-[var(--text-secondary)]">{isAr ? "اضغط على الأصناف لإضافتها" : "Click items to add"}</span>
            </div>
          ) : (
            cart.map(item => (
              <div key={item.product.id} className="p-2.5 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] flex items-center justify-between text-xs">
                <div className="flex-1 min-w-0 pr-2">
                  <div className="font-bold text-[var(--text-primary)] truncate">{isAr ? item.product.nameAr : item.product.nameEn}</div>
                  <div className="text-[10px] text-[var(--positive)] font-mono">
                    {formatCurrency(item.unitPrice, organization.currency, locale)}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center border border-[var(--border)] rounded-lg bg-[var(--bg-surface)]">
                    <button
                      onClick={() => updateQuantity(item.product.id, -1)}
                      className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-2 font-bold font-mono text-[var(--text-primary)] text-xs">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.product.id, 1)}
                      className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <button
                    onClick={() => removeFromCart(item.product.id)}
                    className="p-1 text-[var(--text-secondary)] hover:text-[var(--negative)] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Calculation Summary & Payment Section */}
        <div className="space-y-3 pt-3 border-t border-[var(--border)]">
          {/* Payment Method Selector */}
          <div className="grid grid-cols-4 gap-1.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setPaymentMethod("cash")}
              className={"py-2 rounded-[var(--radius-sm)] flex items-center justify-center gap-1 border transition-all cursor-pointer " + (
                paymentMethod === "cash"
                  ? "bg-[var(--positive-subtle)] text-[var(--positive)] border-[var(--border-strong)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)]"
              )}
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>{isAr ? "نقدي" : "Cash"}</span>
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod("card")}
              className={"py-2 rounded-[var(--radius-sm)] flex items-center justify-center gap-1 border transition-all cursor-pointer " + (
                paymentMethod === "card"
                  ? "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)]"
              )}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{isAr ? "بطاقة" : "Card"}</span>
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod("credit")}
              className={"py-2 rounded-[var(--radius-sm)] flex items-center justify-center gap-1 border transition-all cursor-pointer " + (
                paymentMethod === "credit"
                  ? "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)]"
              )}
            >
              <User className="w-3.5 h-3.5" />
              <span>{isAr ? "آجل" : "Credit"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPaymentMethod("split");
                setSplitCashAmount(Number(grandTotal.toFixed(2)));
                setSplitCardAmount(0);
                setSplitCreditAmount(0);
              }}
              className={"py-2 rounded-[var(--radius-sm)] flex items-center justify-center gap-1 border transition-all cursor-pointer " + (
                paymentMethod === "split"
                  ? "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)]"
              )}
            >
              <span>{isAr ? "مقسم" : "Split"}</span>
            </button>
          </div>

          {/* Treasury / Safe selector for Cash or Card */}
          {(paymentMethod === "cash" || paymentMethod === "card") && (
            <div>
              <label className="text-[11px] font-bold text-[var(--text-secondary)] block mb-1">
                {paymentMethod === "cash"
                  ? (isAr ? "الخزينة المستلمة:" : "Receiving Safe:")
                  : (isAr ? "حساب البنك / شبكة الدفع:" : "Card/Bank Clearing:")}
              </label>
              <select
                value={paymentMethod === "cash" ? effectiveCashTreasuryId : effectiveCardTreasuryId}
                onChange={(e) =>
                  paymentMethod === "cash"
                    ? setSelectedCashTreasuryId(e.target.value)
                    : setSelectedCardTreasuryId(e.target.value)
                }
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                {(paymentMethod === "cash"
                  ? cashTreasuries.length > 0 ? cashTreasuries : treasuryAccounts
                  : bankTreasuries.length > 0 ? bankTreasuries : treasuryAccounts
                ).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nameAr}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Split Payment Inputs */}
          {paymentMethod === "split" && (
            <div className="bg-[var(--bg-subtle)] p-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] space-y-2 text-[11px]">
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-0.5">{isAr ? "نقدي" : "Cash"}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={splitCashAmount}
                    onChange={(e) => setSplitCashAmount(parseFloat(e.target.value) || 0)}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-0.5">{isAr ? "بطاقة" : "Card"}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={splitCardAmount}
                    onChange={(e) => setSplitCardAmount(parseFloat(e.target.value) || 0)}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-0.5">{isAr ? "آجل" : "Credit"}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={splitCreditAmount}
                    onChange={(e) => setSplitCreditAmount(parseFloat(e.target.value) || 0)}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono text-[var(--text-primary)]"
                  />
                </div>
              </div>
              <div className="flex justify-between text-[10px] text-[var(--text-secondary)]">
                <span>{isAr ? "المتبقي للتوزيع:" : "Remaining:"}</span>
                <span className="font-mono font-bold">
                  {(grandTotal - (splitCashAmount + splitCardAmount + splitCreditAmount)).toFixed(2)}
                </span>
              </div>
            </div>
          )}

          {/* Breakdown */}
          <div className="bg-[var(--bg-subtle)] p-3 rounded-[var(--radius-md)] border border-[var(--border)] space-y-1.5 text-xs">
            <div className="flex justify-between text-[var(--text-secondary)]">
              <span>{isAr ? "المجموع الفرعي:" : "Subtotal:"}</span>
              <span className="font-mono font-bold text-[var(--text-primary)]">{formatCurrency(subtotal, organization.currency, locale)}</span>
            </div>
            <div className="flex justify-between text-[var(--text-secondary)]">
              <span>{isAr ? ("ضريبة القيمة المضافة (" + organization.defaultVatRate + "%):") : "VAT Total:"}</span>
              <span className="font-mono font-bold text-[var(--positive)]">{formatCurrency(taxTotal, organization.currency, locale)}</span>
            </div>
            <div className="flex justify-between text-sm font-black text-[var(--text-primary)] pt-1.5 border-t border-[var(--border)]">
              <span>{isAr ? "الإجمالي الصافي:" : "Grand Total:"}</span>
              <span className="font-mono text-[var(--positive)]">{formatCurrency(grandTotal, organization.currency, locale)}</span>
            </div>
          </div>

          {/* Checkout Button */}
          <button
            disabled={cart.length === 0 || isSubmitting || !activeShift}
            onClick={handleCheckout}
            title={!activeShift ? (isAr ? "افتح وردية أولاً" : "Open shift first") : undefined}
            className="w-full py-3 bg-[var(--brand)] hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed text-[var(--brand-on)] text-sm font-bold rounded-[var(--radius-md)] flex items-center justify-center gap-2 transition-all active:scale-98 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>{isAr ? "جاري معالجة الفاتورة..." : "Processing Sale..."}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5" />
                <span>{isAr ? "إتمام البيع وطباعة الفاتورة" : "Complete Sale & Print"}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* ZATCA Tax Invoice Modal View */}
      <ZatcaInvoiceModal
        invoice={lastIssuedInvoice}
        isOpen={showZatcaModal}
        onClose={() => setShowZatcaModal(false)}
      />
    </div>
  );
}
