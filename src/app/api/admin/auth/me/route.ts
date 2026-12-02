import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAdminSession(req);
    return NextResponse.json({ data: { user } });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/auth/me");
  }
}
