import { aiEnabled, chatStream, type ChatTurn } from "@/lib/ai";
import { provider } from "@/lib/data";
import { bad, compLabel, localeOf } from "@/lib/http";
import { predictFor } from "@/lib/service";
import { consumeChat, currentAccount } from "@/lib/account";
import { track } from "@/lib/activity";
import { PLANS } from "@/lib/plans";

export const maxDuration = 60;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { team1Id, team2Id, message } = body ?? {};
  if (typeof team1Id !== "string" || typeof team2Id !== "string") return bad("team1Id et team2Id requis");
  if (typeof message !== "string" || !message.trim() || message.length > 500) return bad("Message invalide");
  if (!aiEnabled()) return bad("IA non configurée", 503);
  const history: ChatTurn[] = Array.isArray(body?.history)
    ? body.history
        .filter((m: ChatTurn) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
        .slice(-12) // only the last turns: a long history would multiply the AI cost of each message
        .map((m: ChatTurn) => ({ role: m.role, content: m.content.slice(0, 2000) }))
    : [];
  // Messages must alternate and start with the user.
  while (history.length && history[0].role !== "user") history.shift();
  if (history.length && history[history.length - 1].role === "user") history.pop();
  const locale = localeOf(body?.locale);
  const acc = await currentAccount();
  if (acc === null) return bad("Connecte-toi pour discuter avec l'IA.", 401);
  if (acc) {
    const use = await consumeChat(acc);
    if (!use.ok) return bad(PLANS[acc.plan].chat ? "limit_reached" : "upgrade_required", 403);
    track("chat");
  }
  const P = await predictFor(team1Id, team2Id).catch(() => null);
  if (!P) return bad("Équipe introuvable", 404);
  const comp = P.fixture ? await provider().getCompetition(P.fixture.compId) : null;
  return new Response(chatStream(P, locale, compLabel(comp, locale), history, message.trim()), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
