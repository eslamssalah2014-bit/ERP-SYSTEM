import { NextResponse } from "next/server";
import {
  requestScopedSupabaseAdmin as supabaseAdmin,
  runWithTenantContext,
  TenantAccessError,
} from "@/lib/saas/request-context";
import { mapDatabaseErrorToArabic } from "@/lib/server/erp-errors";
import { parseModuleQueryParams, queryERPModule } from "@/lib/server/module-query";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function jsonNoCache(payload: any, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
    },
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ module: string }> }
) {
  try {
    const resolvedParams = await context.params;
    const moduleName = (resolvedParams?.module || "").trim();
    const url = new URL(request.url, "http://localhost:3000");
    const queryParams = parseModuleQueryParams(url);

    return await runWithTenantContext(request, async () => {
      const result = await queryERPModule(supabaseAdmin, moduleName, queryParams);
      return jsonNoCache({
        success: true,
        ...result,
      });
    });
  } catch (error: any) {
    if (error instanceof TenantAccessError) {
      return jsonNoCache({ success: false, code: error.code, error: error.message }, error.statusCode);
    }
    const arabicMsg = mapDatabaseErrorToArabic(error);
    return jsonNoCache({ success: false, error: arabicMsg }, 400);
  }
}
