// Scanner IA: per-user rate limits, on top of the plan's daily allowance. Kept in memory
// per server instance: enough to stop bursts and abuse without a database round trip.

const windows = new Map<string, number[]>();

/** True when the caller may go on; false once `max` calls were made within `ms`. */
export function allow(id: string, max: number, ms: number, now = Date.now()): boolean {
  const list = (windows.get(id) ?? []).filter((t) => now - t < ms);
  if (list.length >= max) {
    windows.set(id, list);
    return false;
  }
  list.push(now);
  windows.set(id, list);
  if (windows.size > 5000) for (const [k, v] of windows) if (!v.some((t) => now - t < ms)) windows.delete(k);
  return true;
}

/** Reads per user: 12 per 10 minutes. Analyses: 20 per 10 minutes. */
export const READ_LIMIT = { max: 12, ms: 10 * 60_000 };
export const ANALYZE_LIMIT = { max: 20, ms: 10 * 60_000 };

/** Who is calling, for the limits: the account, or the IP in demo mode. */
export const callerId = (req: Request, accId?: string) => accId ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "anon";

/** Checks the first bytes of an image against its declared type (never trust the extension). */
export function sniff(b64: string): "image/jpeg" | "image/png" | "image/webp" | null {
  let head: Buffer;
  try {
    head = Buffer.from(b64.slice(0, 24), "base64");
  } catch {
    return null;
  }
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "image/png";
  if (head.toString("ascii", 0, 4) === "RIFF" && head.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}
