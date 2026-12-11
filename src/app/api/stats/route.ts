import type { NextRequest } from "next/server";
import { fail, sharedCache } from "@/lib/secure";
import { getStats } from "@/lib/store";
import type { Mode } from "@/lib/types";
import { guard } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  const mode = req.nextUrl.searchParams.get("mode");
  if (mode && mode !== "swing" && mode !== "scalping") return fail("bad mode");
  try {
    return Response.json(await getStats((mode as Mode) || undefined), { headers: sharedCache });
  } catch {
    return fail("database error", 500);
  }
}
