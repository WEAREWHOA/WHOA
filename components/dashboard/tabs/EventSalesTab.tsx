import Link from "next/link";
import { signupToWorkEventAction } from "@/lib/actions";
import type { EventSalesSignup, ScheduleEntry } from "@/lib/eventSales";
import type { EventInfo } from "@/lib/events";

const STATUS_LABEL: Record<EventSalesSignup["status"], string> = {
  pending: "Pending approval",
  approved: "You're scheduled ✓",
  declined: "Not approved for this one",
};

// Per-event "Event Details" pages, keyed by event id — only events with a
// real details page built get a link here. See
// components/eventSales/ssbd2026/EventDetails.tsx for the first example.
const EVENT_DETAILS_HREF: Record<string, string> = {
  "ssbd-2026": "/event-sales/ssbd-2026",
};

function EventSignupRow({
  code,
  event,
  signup,
}: {
  code: string;
  event: EventInfo;
  signup?: EventSalesSignup;
}) {
  return (
    <div className="card-surface rounded-2xl border border-border p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="font-display text-lg">{event.title}</p>
        <p className="mt-0.5 text-sm text-muted">
          {event.dateLabel} · {event.timeLabel}
        </p>
        <p className="text-sm text-muted">{event.venue}</p>
      </div>

      {signup ? (
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span
            className={`rounded-full px-4 py-2 text-xs font-semibold tracking-wide uppercase ${
              signup.status === "approved"
                ? "bg-tier-icon text-foreground"
                : signup.status === "declined"
                  ? "border border-border-strong text-muted"
                  : "bg-flame-2/15 text-flame-ink"
            }`}
          >
            {STATUS_LABEL[signup.status]}
          </span>
          {signup.status === "approved" && EVENT_DETAILS_HREF[event.id] && (
            <Link
              href={EVENT_DETAILS_HREF[event.id]}
              className="text-flame text-xs font-semibold tracking-wide uppercase hover:underline"
            >
              Event details →
            </Link>
          )}
        </div>
      ) : (
        <form action={signupToWorkEventAction}>
          <input type="hidden" name="code" value={code} />
          <input type="hidden" name="eventId" value={event.id} />
          <button
            type="submit"
            className="btn-flame shrink-0 rounded-full px-5 py-2.5 text-sm font-semibold tracking-wide uppercase"
          >
            Sign up to work
          </button>
        </form>
      )}
      </div>

      {/* On every event, not once at the top of the page. Somebody who
          needs to cancel is looking at the one event they cannot work,
          and the instruction has to be on it -- a notice they scrolled
          past when they signed up weeks ago is not where they will
          look. */}
      <p className="mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted">
        If you need to cancel an event, please contact WASANI or email us at{" "}
        <a href="mailto:info@wearewhoa.com" className="text-flame hover:underline">
          info@wearewhoa.com
        </a>{" "}
        ASAP.
      </p>
    </div>
  );
}

export default function EventSalesTab({
  code,
  upcoming,
  signups,
  schedule,
  workSignup,
}: {
  code: string;
  upcoming: EventInfo[];
  signups: EventSalesSignup[];
  schedule: ScheduleEntry[];
  workSignup?: string;
}) {
  const signupByEvent = new Map(signups.map((s) => [s.eventId, s]));

  return (
    <div>
      <div className="border-flame-2/40 bg-flame-2/10 rounded-xl border px-5 py-4 text-sm text-muted">
        Sign up to work any event below — we&apos;ll review and confirm by email, and approved
        events land in your schedule. New to the crew?{" "}
        <Link href="/event-sales/welcome-guide" className="text-flame font-medium hover:underline">
          Read the Welcome Guide
        </Link>
        .
      </div>

      {workSignup === "requested" && (
        <p className="mt-4 rounded-lg border border-flame-2/40 bg-flame-2/10 px-4 py-3 text-sm text-flame-ink">
          Request sent — we&apos;ll confirm by email once it&apos;s approved.
        </p>
      )}
      {workSignup === "error" && (
        <p className="mt-4 rounded-lg border border-flame-1/40 bg-flame-1/10 px-4 py-3 text-sm text-flame-ink">
          Something went wrong sending that request — try again.
        </p>
      )}

      <h3 className="font-display mt-8 text-xl">Your schedule</h3>
      {schedule.length === 0 ? (
        <p className="mt-4 rounded-xl border border-border px-5 py-4 text-sm text-muted">
          Nothing scheduled yet — sign up to work an event below.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {schedule.map(({ event }) => (
            <EventSignupRow key={event.id} code={code} event={event} signup={signupByEvent.get(event.id)} />
          ))}
        </div>
      )}

      <h3 className="font-display mt-8 text-xl">Upcoming events</h3>
      {upcoming.length === 0 ? (
        <p className="mt-4 rounded-xl border border-border px-5 py-4 text-sm text-muted">
          No upcoming events right now.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {upcoming.map((event) => (
            <EventSignupRow key={event.id} code={code} event={event} signup={signupByEvent.get(event.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
