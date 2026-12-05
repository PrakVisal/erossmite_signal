import { fail, noStore } from "@/lib/secure";
import { getHeartbeat } from "@/lib/store";
import { guard } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  try {
    return Response.json(await getHeartbeat(), { headers: noStore });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "database error", 500);
  }
}
