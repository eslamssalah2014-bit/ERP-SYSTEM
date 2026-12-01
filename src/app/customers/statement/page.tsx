"use client";

import React, { Suspense } from "react";
import { CustomerStatementContent } from "@/components/customers/CustomerStatementContent";
import TableSkeleton from "@/components/ui/TableSkeleton";

export default function CustomerStatementPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} columns={7} summaryCards={4} isAr={true} />}>
      <CustomerStatementContent />
    </Suspense>
  );
}
