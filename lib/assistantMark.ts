// Markers inside the assistant's streamed text. Shared by the server and the browser.

/** Starts an assistant reply that is an error notice, not an answer: the browser shows it as
 * such and never sends it back as conversation history. */
export const ASSISTANT_DOWN_MARK = "\u2063⚠ ";

/** A combo built for the user, shown as a card with "Ajouter au carnet". */
export interface ComboCard {
  kind: "combo";
  style: "prudent" | "balanced" | "bold" | "target";
  /** Chance that every leg wins, 0-1, and the matching fair odds. */
  p: number;
  fair: number;
  /** Total odds: real bookmaker prices where we have them, else our estimate (1 / chance). */
  odds: number;
  /** Every leg is priced by bookmakers (else the odds are an estimate). */
  oddsReal: boolean;
  legs: { match: string; pick: string; kickoff: string; p: number; odds: number; real: boolean }[];
  /** Ready-made line for the bet log. */
  label: string;
}

const CARD = "\u2063CARD";
const NOTE = "\u2063NOTE";
const END = "\u2063END";

export const cardMark = (c: ComboCard) => `${CARD}${JSON.stringify(c)}${END}\n`;
/** Something the user asked the assistant to remember (kept in their browser). */
export const noteMark = (note: string) => `${NOTE}${JSON.stringify(note)}${END}\n`;

/** Splits a streamed reply into its text, its combo cards and the notes to remember. A marker
 * that is still arriving is hidden until it is complete. */
export function splitMarks(raw: string): { text: string; cards: ComboCard[]; notes: string[] } {
  const cards: ComboCard[] = [];
  const notes: string[] = [];
  let text = raw.replace(/\u2063(CARD|NOTE)([\s\S]*?)\u2063END\n?/g, (_m, kind: string, body: string) => {
    try {
      const v = JSON.parse(body);
      if (kind === "CARD" && v?.kind === "combo" && Array.isArray(v.legs)) cards.push(v as ComboCard);
      if (kind === "NOTE" && typeof v === "string") notes.push(v);
    } catch {
      /* broken marker: drop it */
    }
    return "";
  });
  const open = text.search(/\u2063(CARD|NOTE)/);
  if (open >= 0) text = text.slice(0, open);
  return { text: text.replace(/^\n+/, ""), cards, notes };
}
