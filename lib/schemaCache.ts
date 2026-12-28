/**
 * Telling "the migration has not been run" apart from "the API has not
 * noticed it yet".
 *
 * These two look identical from the outside and need opposite actions,
 * and getting them the wrong way round is how somebody is told to run a
 * migration they ran ten minutes ago.
 *
 * WHAT IS ACTUALLY HAPPENING. Supabase puts PostgREST in front of
 * Postgres, and PostgREST holds its own cached copy of the schema. It
 * answers from that copy, so:
 *
 *   PGRST205  "Could not find the table 'public.x' in the schema cache"
 *   PGRST204  "Could not find the 'x' column of 'y' in the schema cache"
 *
 * are raised BEFORE the statement reaches Postgres, against a snapshot
 * that may predate the migration. The table or column can be sitting
 * there perfectly while every request about it is refused.
 *
 * Postgres's own answers, 42P01 and 42703, mean the thing really is
 * not there.
 *
 * NO ERROR CAN TELL YOU WHICH, in the PGRST cases. The error says only
 * "the cache has no such thing", and a stale cache and a missing table
 * produce exactly that. Anything claiming to know is guessing, so this
 * reports what it saw and names both remedies in the order worth
 * trying.
 *
 * Pure, and importable from anywhere: no database, no Node, no
 * server-only.
 */

export interface SchemaProblem {
  /** "table" or "column", as far as the error says. */
  kind: "table" | "column";
  /** What could not be found, if the message named it. */
  missing: string | null;
  /**
   * True when the answer came from PostgREST's cache rather than from
   * Postgres, which is the case where the thing may well exist.
   */
  cached: boolean;
}

/**
 * Reads a Supabase error and says whether it is about something the
 * schema does not have. Returns null for every other failure, which
 * matters: a unique-index violation reported as a missing migration
 * sends somebody off to run SQL that will not help.
 */
export function schemaProblem(error: { code?: string; message?: string }): SchemaProblem | null {
  const code = error.code ?? "";
  const message = error.message ?? "";
  const lower = message.toLowerCase();

  // ── PostgREST's cache ────────────────────────────────────────────
  if (code === "PGRST205") {
    return { kind: "table", missing: quoted(message), cached: true };
  }
  if (code === "PGRST204") {
    return { kind: "column", missing: quoted(message), cached: true };
  }
  // The codes are not always passed through, so the wording is a
  // fallback. "schema cache" only ever appears in PostgREST's own.
  if (lower.includes("schema cache")) {
    return {
      kind: lower.includes("table") ? "table" : "column",
      missing: quoted(message),
      cached: true,
    };
  }

  // ── Postgres itself ──────────────────────────────────────────────
  //
  // COLUMNS ARE TESTED FIRST, and the order is the whole correctness of
  // this branch. Postgres words a missing column as `column "slug" of
  // relation "products" does not exist`, which also satisfies the
  // relation pattern below. Checked the other way round, a missing
  // column on a perfectly good table is reported as a missing table,
  // and whoever reads that goes looking for a migration that ran.
  if (code === "42703" || /column .* does not exist|could not find the .* column/.test(lower)) {
    return { kind: "column", missing: quoted(message), cached: false };
  }
  if (code === "42P01" || /relation .* does not exist/.test(lower)) {
    return { kind: "table", missing: quoted(message), cached: false };
  }

  return null;
}

/**
 * What to do about it, for whoever is looking at the screen.
 *
 * Both remedies, because the error cannot distinguish them (see above).
 * The reload goes first: it is instant, harmless, and the more likely
 * of the two for anybody who has just run the migration.
 */
export function schemaProblemAdvice(problem: SchemaProblem, migration: string): string {
  const thing = problem.missing
    ? `${problem.kind === "table" ? "table" : "column"} ${problem.missing}`
    : `that ${problem.kind}`;

  if (!problem.cached) {
    return `The database says it has no ${thing}. Run ${migration} in the Supabase SQL editor.`;
  }

  return (
    `The API cannot find ${thing}. That means one of two things and it cannot tell them apart: ` +
    `either its cached copy of the schema predates the migration, or the migration has not run. ` +
    `Run NOTIFY pgrst, 'reload schema'; first, and if it still fails, run ${migration}.`
  );
}

/** The first single- or double-quoted thing in a message, if any. */
function quoted(message: string): string | null {
  return /'([^']+)'|"([^"]+)"/.exec(message)?.slice(1).find(Boolean) ?? null;
}
