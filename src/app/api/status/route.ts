import { fail, sharedCache } from "@/lib/secure";
import { getHeartbeat } from "@/lib/store";
import { guard } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  try {
    return Response.json(await getHeartbeat(), { headers: sharedCache });
  } catch {
    return fail("database error", 500);
  }
}
