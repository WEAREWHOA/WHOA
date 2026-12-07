import type { Check } from "@/lib/artProductChecks";

/**
 * The automatic checks, as a list.
 *
 * ONE COMPONENT, SHOWN TO BOTH SIDES, which is the whole point. The
 * artist sees it on the wizard's preview step before submitting; staff
 * see the identical list, in the identical words, on the review queue.
 * Nothing comes back from review for a reason the artist was never
 * shown, and a reviewer reading a green list is the one-minute approval
 * this was built for.
 *
 * No "use client": it renders the same in the wizard, which is a client
 * component, and on the admin tab, which is a server one.
 */
export default function ChecksList({ checks, dense }: { checks: Check[]; dense?: boolean }) {
  const fails = checks.filter((c) => c.level === "fail");
  const warns = checks.filter((c) => c.level === "warn");

  // Failures first, then the things worth a look, then the green ones.
  // A reviewer who reads only the top of this list has read the part
  // that matters.
  const order: Record<Check["level"], number> = { fail: 0, warn: 1, pass: 2 };
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);

  return (
    <div className={dense ? "" : "rounded-xl border border-border-strong p-4"}>
      <p className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">
        Checks
        <span className="ml-2 font-normal tracking-normal normal-case">{summary(fails.length, warns.length)}</span>
      </p>
      <ul className={`${dense ? "mt-2" : "mt-3"} space-y-1.5`}>
        {sorted.map((c) => (
          <li key={c.id} className="flex gap-2 text-xs">
            <span aria-hidden className={mark(c.level)}>
              {c.level === "pass" ? "✓" : c.level === "warn" ? "!" : "✕"}
            </span>
            <span>
              {/* Read out for anyone not seeing the glyph. */}
              <span className="sr-only">{c.level === "pass" ? "Passed: " : c.level === "warn" ? "Check: " : "Failed: "}</span>
              <span className={c.level === "pass" ? "text-muted" : ""}>{c.label}</span>
              {c.detail && <span className="mt-0.5 block text-muted">{c.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function summary(fails: number, warns: number): string {
  if (fails > 0) return `${fails} to fix`;
  if (warns > 0) return `ready, ${warns} to glance at`;
  return "all clear";
}

/**
 * Both signal colours here are the ink variants, not the fills:
 * --ok-ink at 6:1 and --flame-ink at 5:1 on paper. The brand yellow and
 * orange are for shapes. See the notes beside them in app/globals.css.
 */
function mark(level: Check["level"]): string {
  if (level === "pass") return "text-ok-ink";
  if (level === "warn") return "text-flame-ink";
  return "text-flame-1";
}
