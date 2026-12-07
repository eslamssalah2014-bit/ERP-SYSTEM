"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { PageHeader } from "@/components/ui/primitives/BrandMotifs";
import { EmptyState } from "@/components/ui/primitives/EmptyState";
import { Button } from "@/components/ui/primitives/Button";

export default function PosShiftsPage() {
  const router = useRouter();
  const { locale } = useERP();
  const isAr = locale === "ar";

  return (
    <div className="space-y-4">
      <PageHeader
        title={isAr ? "ورديات الكاشير" : "POS Shifts"}
        subtitle={
          isAr
            ? "متابعة فتح وإغلاق الورديات وجرد عهدة الصندوق اليومية"
            : "Track shift openings, closings, and cash drawer reconciliations"
        }
        actions={
          <Link href="/pos">
            <Button variant="primary">
              {isAr ? "فتح شاشة الكاشير" : "Open POS Terminal"}
            </Button>
          </Link>
        }
      />

      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] py-8">
        <EmptyState
          message={isAr ? "لا توجد ورديات مسجلة بعد" : "No POS shifts recorded yet"}
          detail={
            isAr
              ? "سيتم عرض سجل ورديات الكاشير وفروقات الجرد هنا فور تفعيل إدارة الورديات."
              : "Cashier shift logs and drawer reconciliation summaries will appear here once enabled."
          }
          actionLabel={isAr ? "الانتقال إلى نقطة البيع" : "Go to POS"}
          onAction={() => router.push("/pos")}
        />
      </div>
    </div>
  );
}
