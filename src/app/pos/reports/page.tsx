"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { PageHeader } from "@/components/ui/primitives/BrandMotifs";
import { EmptyState } from "@/components/ui/primitives/EmptyState";
import { Button } from "@/components/ui/primitives/Button";

export default function PosReportsPage() {
  const router = useRouter();
  const { locale } = useERP();
  const isAr = locale === "ar";

  return (
    <div className="space-y-4">
      <PageHeader
        title={isAr ? "تقارير نقطة البيع" : "POS Reports"}
        subtitle={
          isAr
            ? "ملخص مبيعات الكاشير اليومية، طرق الدفع، وأداء نقاط البيع"
            : "Daily cashier sales summaries, payment methods, and terminal performance"
        }
        actions={
          <Link href="/sales/reports">
            <Button variant="secondary">
              {isAr ? "تقارير المبيعات العامة" : "General Sales Reports"}
            </Button>
          </Link>
        }
      />

      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] py-8">
        <EmptyState
          message={isAr ? "تقارير نقطة البيع قيد التجهيز" : "POS Reports coming soon"}
          detail={
            isAr
              ? "يمكنك حالياً مراجعة مبيعات نقطة البيع الكاملة من خلال تقارير المبيعات العامة."
              : "You can currently review all POS sales inside the general sales reports."
          }
          actionLabel={isAr ? "فتح شاشة الكاشير" : "Open POS Terminal"}
          onAction={() => router.push("/pos")}
        />
      </div>
    </div>
  );
}
