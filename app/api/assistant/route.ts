import { aiEnabled, type ChatTurn } from "@/lib/ai";
import { assistantStream, cleanContext } from "@/lib/assistant";
import { ASSISTANT_DOWN_MARK } from "@/lib/assistantMark";
import { bad, localeOf } from "@/lib/http";
import { consumeChat, currentAccount } from "@/lib/account";
import { track } from "@/lib/activity";
import { PLANS } from "@/lib/plans";

export const maxDuration = 120;

// The assistant on every page: any football question, answered with our model's numbers.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const message = body?.message;
  if (typeof message !== "string" || !message.trim() || message.length > 800) return bad("Message invalide");
  if (!aiEnabled()) return bad("IA non configurée", 503);
  const history: ChatTurn[] = Array.isArray(body?.history)
    ? body.history
        .filter((m: ChatTurn) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim() && !m.content.startsWith(ASSISTANT_DOWN_MARK))
        .slice(-12) // only the last turns: a long history would multiply the AI cost of each message
        .map((m: ChatTurn) => ({ role: m.role, content: m.content.slice(0, 3000) }))
    : [];
  // Messages must alternate and start with the user.
  while (history.length && history[0].role !== "user") history.shift();
  const clean = history.filter((m, i) => i === 0 || m.role !== history[i - 1].role);
  if (clean.length && clean[clean.length - 1].role === "user") clean.pop();
  const acc = await currentAccount();
  if (acc === null) return bad("Connecte-toi pour discuter avec l'IA.", 401);
  if (acc) {
    const use = await consumeChat(acc);
    if (!use.ok) return bad(PLANS[acc.plan].chat ? "limit_reached" : "upgrade_required", 403);
    track("chat");
  }
  // Where the user is (page, open match, favourite clubs, time zone) and their offer.
  const context = { ...cleanContext(body?.context), plan: acc ? acc.plan : undefined };
  return new Response(assistantStream(localeOf(body?.locale), clean, message.trim(), context), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
