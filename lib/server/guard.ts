import "server-only";
import { timingSafeEqual } from "node:crypto";

// Google's free plan allows about 60 requests a day in total, so one visitor can't use them all.
const PER_VISITOR = Number(process.env.AI_DAILY_LIMIT) || 12;
const EVERYONE = Number(process.env.AI_TOTAL_DAILY_LIMIT) || 60;
const MAX_BODY = 60_000;

export type Refusal = { status: number; code: "adult" | "access-code" | "limit" | "invalid"; message: string };
const refuse = (status: number, code: Refusal["code"], message: string): Refusal => ({ status, code, message });

/** Decide whether a request may use the AI. Returns the parsed body, or the reason it may not. */
export async function admit(request: Request): Promise<{ body: unknown } | { refusal: Refusal }> {
  // Only this site's own pages may ask.
  if (!URL.canParse(request.headers.get("origin") ?? "") || new URL(request.headers.get("origin")!).host !== request.headers.get("host")) return { refusal: refuse(403, "invalid", "This request didn't come from Board View.") };
  if (request.headers.get("x-adult") !== "yes") return { refusal: refuse(403, "adult", "Confirm that you're 18 or older first.") };
  const code = process.env.AI_ACCESS_CODE;
  if (code && !isSame(decoded(request.headers.get("x-access-code") ?? ""), code)) return { refusal: refuse(401, "access-code", "Enter the access code you were given.") };

  const raw = await request.text();
  if (raw.length > MAX_BODY) return { refusal: refuse(413, "invalid", "That's too long to send.") };
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return { refusal: refuse(400, "invalid", "The request couldn't be read.") }; }

  const day = new Date().toISOString().slice(0, 10);
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "local";
  if ((await count(`ai:${day}:${visitor}`)) > PER_VISITOR) return { refusal: refuse(429, "limit", "You've reached today's limit for AI requests. The built-in projects still work.") };
  if ((await count(`ai:${day}:all`)) > EVERYONE) return { refusal: refuse(429, "limit", "Board View has used up today's AI requests. Try again tomorrow.") };
  return { body };
}

function decoded(text: string): string {
  try { return decodeURIComponent(text); } catch { return ""; }
}

function isSame(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a.trim()), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

const counts = new Map<string, number>();

/** Count in Upstash Redis when it's set up, so every server shares one count. Otherwise count on this server. */
async function count(key: string): Promise<number> {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  if (url && token) {
    try {
      const response = await fetch(`${url}/pipeline`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(3000), headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify([["INCR", key], ["EXPIRE", key, 90_000]]) });
      const [{ result }] = (await response.json()) as [{ result: number }];
      if (typeof result === "number") return result;
    } catch { /* Count here instead. */ }
  }
  const today = key.split(":")[1];
  for (const old of counts.keys()) if (old.split(":")[1] !== today) counts.delete(old);
  const next = (counts.get(key) ?? 0) + 1;
  counts.set(key, next);
  return next;
}
