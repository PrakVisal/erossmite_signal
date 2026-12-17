import { guard } from "@/lib/guard";
import { NEWS_FEED, parseFeed, type NewsResponse } from "@/lib/news";
import { fail, sharedCache } from "@/lib/secure";
import { claimNewsLoad, getNews, saveNews } from "@/lib/store";

export const dynamic = "force-dynamic";

const MAX_AGE_SEC = 3600; // the feed changes rarely and limits how often it may be read

/**
 * USD news of the week, the same for every viewer. The first call after an hour reloads the feed (one at a time,
 * at most every 10 minutes); when that fails the saved news stays.
 */
export async function GET() {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  try {
    let news = await getNews();
    if ((!news || news.age_sec > MAX_AGE_SEC) && (await claimNewsLoad())) {
      const events = await loadFeed();
      if (events) {
        await saveNews(events);
        news = { events, age_sec: 0 };
      }
    }
    const body: NewsResponse = news ?? { events: null, age_sec: null };
    return Response.json(body, { headers: sharedCache });
  } catch {
    return fail("database error", 500);
  }
}

async function loadFeed() {
  try {
    const r = await fetch(NEWS_FEED, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    return r.ok ? parseFeed(await r.json()) : null;
  } catch {
    return null; // feed down or not JSON
  }
}
