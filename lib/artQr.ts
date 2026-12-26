/**
 * The code on the sticker.
 *
 * ONE CODE. THREE OUTCOMES. The same eight characters are printed once
 * and do three different things depending on who reads them:
 *
 *   The POS reads it in-app.    No navigation at all. The register
 *                               decodes the code off a camera frame or
 *                               takes it from a wedge scanner, matches
 *                               it, and adds the line to the ticket it
 *                               is already on. It never follows the URL.
 *
 *   Signed-in staff scan with   The phone opens /q/<code>, the server
 *   a phone camera.             sees a session with POS access, and
 *                               sends them to the register with the
 *                               item on the ticket.
 *
 *   A shopper scans the tag.    /q/<code> sends them to the product
 *                               page, which is what pointing a camera
 *                               at a price tag means.
 *
 * WHAT IS NOT POSSIBLE, SAID PLAINLY. A QR code cannot know who is
 * scanning it before something opens. It is a string on paper. So the
 * split is not in the code, it is in the two readers: the POS decodes
 * the string itself and never navigates, and for everybody else the
 * server decides what the URL means at the moment it is opened. There
 * is no third design where a phone camera scans a code and nothing
 * opens; the camera app does that, not us.
 *
 * WHY ONE URL AND NOT TWO. A label with a staff URL and a label with a
 * public URL would be two labels, printed at different times, and the
 * wrong one would end up on the shelf. One label, and the decision is
 * made by whoever reads it.
 *
 * Pure: no database, no DOM, no network. The browser imports this to
 * decode what the camera saw, and the server imports the same functions
 * to mint codes and to read the URL. lib/artRetail.ts does the storing.
 */

/**
 * Crockford base32, minus the vowels that make words.
 *
 * No I, L, O or U. I and L are 1, O is 0, and dropping U means nothing
 * it generates can be read out as a word, which matters for a code
 * printed on a sticker in a shop and read aloud over a counter.
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const CODE_LENGTH = 8;

/**
 * 32^8 is about a thousand billion. At any stock level this shop will
 * ever hold, a collision is not something worth handling in the happy
 * path; lib/artRetail.ts retries on the unique index rather than
 * pretending it cannot happen.
 */
export function mintCode(random: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    out += ALPHABET[Math.floor(random() * ALPHABET.length)];
  }
  return out;
}

/**
 * Tidy up what somebody typed or what a scanner sent.
 *
 * Case is folded and the ambiguous characters are mapped to what they
 * were meant to be, because a human reading a code off a sticker WILL
 * type O for 0 and l for 1 and should not be told they are wrong.
 * Hyphens and spaces are dropped so AB12-CD34 and "ab12 cd34" are the
 * same code.
 *
 * U IS LEFT ALONE, although it is not in the alphabet either. I/L and 0
 * look like 1 and O, which is exactly why they were excluded, so
 * mapping them back is reading what was meant. U looks like nothing in
 * particular: mapping it to V would turn an unreadable code into a
 * valid one for a DIFFERENT item, which at a till is worse than saying
 * "that is not a code" and asking again.
 */
export function normaliseCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
}

export function isCode(raw: string): boolean {
  const code = normaliseCode(raw);
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));
}

/**
 * The code out of whatever the scanner handed over.
 *
 * Takes the full URL off a QR code, a /q/<code> path, or the bare code
 * typed in by hand, and returns the code or nothing. Same shape as
 * parseTicketId in lib/eventRsvps.ts, which the door scanner has used
 * since the first event: a scanner is allowed to give you a URL and the
 * reader is not allowed to care.
 *
 * Deliberately does not use `new URL`. A wedge scanner can send the
 * string with a trailing newline, a missing scheme, an AIM identifier
 * like `]Q1` in front of it, or the host of whatever domain the label
 * was printed under, and none of those should stop a code being
 * recognised. The /q/ segment is found wherever it sits.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO: hunt for any eight characters
 * that happen to be in the alphabet. That was the first version of
 * this, and it broke the till. The alphabet is almost all of the
 * alphabet, so a SKU (`TEECLASSICM`) and even an ordinary word
 * (`hello there`, normalised to `HE110THERE`) contain an eight-run that
 * matched, and the register then reported a real SKU as an unknown tag
 * instead of falling through to look it up. Our labels encode a URL, so
 * the /q/ branch already covers a code sitting inside something longer;
 * anything else is read as a bare code or not at all.
 */
export function parseScanned(scanned: string): string | undefined {
  const text = scanned.trim();
  if (!text) return undefined;

  // A URL, ours or otherwise: take the segment after /q/.
  const fromPath = text.match(/\/q\/([0-9A-Za-z]+)/);
  if (fromPath && isCode(fromPath[1])) return normaliseCode(fromPath[1]);

  // Bare, which is what a hand-typed code and most wedge scanners give.
  if (isCode(text)) return normaliseCode(text);

  return undefined;
}

/** The path a label points at. Short on purpose: it is printed small. */
export function codePath(code: string): string {
  return `/q/${normaliseCode(code)}`;
}

/** What actually goes in the QR, which has to be absolute. */
export function codeUrl(code: string, siteUrl: string): string {
  return `${siteUrl.replace(/\/$/, "")}${codePath(code)}`;
}

/**
 * What /q/<code> should do for this reader.
 *
 * Here rather than in the route so the decision can be exercised
 * without a request, and so the POS and the route cannot drift on what
 * "staff" means.
 */
export type ScanOutcome =
  | { kind: "register"; code: string }
  | { kind: "product"; code: string }
  | { kind: "unknown"; code: string }
  | { kind: "retired"; code: string };

export function outcomeFor(input: {
  code: string;
  /** The code is in the table at all. */
  known: boolean;
  /** Retired: the sticker may still be on a shelf. */
  voided: boolean;
  /** A signed-in session that may work a till. */
  staffWithPos: boolean;
}): ScanOutcome {
  if (!input.known) return { kind: "unknown", code: input.code };
  if (input.voided) return { kind: "retired", code: input.code };
  return { kind: input.staffWithPos ? "register" : "product", code: input.code };
}

/**
 * How many labels a product needs.
 *
 * One per variant, because a variant is what gets rung up: the medium
 * and the large are two things on two shelves and cannot share a
 * sticker. A product with one variant gets one, with no label text for
 * a size nobody chose between.
 */
export function labelsFor(product: {
  variants: { label: string }[];
}): { variantLabel: string | null }[] {
  if (product.variants.length <= 1) return [{ variantLabel: null }];
  return product.variants.map((v) => ({ variantLabel: v.label }));
}
