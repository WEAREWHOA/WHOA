import Link from "next/link";
import type { Metadata } from "next";
import { applyAction } from "./actions";
import HumanCheck from "@/components/forms/HumanCheck";

export const metadata: Metadata = {
  // Self-canonical, so the ?cfa=gpl / ?si=true tracking variants
  // Square Online sprayed around consolidate here instead of
  // competing as separate pages.
  alternates: { canonical: "/apply" },
  title: "Apply",
  description: "Apply to become a WHOA ambassador.",
};

const errorMessages: Record<string, string> = {
  missing: "Enter your name and a valid email to continue.",
  "weak-password": "Password must be at least 8 characters.",
  "password-mismatch": "Passwords don't match.",
  server: "Something went wrong creating your account — please try again.",
  human:
    "We couldn't verify that came from a person. Reload the page and try again.",
};

export default async function ApplyPage(props: PageProps<"/apply">) {
  const params = await props.searchParams;
  const error = typeof params?.error === "string" ? params.error : undefined;
  const message = error ? errorMessages[error] : undefined;

  return (
    <section className="bg-flame-radial flex flex-1 items-center justify-center px-6 py-20">
      <div className="card-surface w-full max-w-md rounded-2xl p-8 sm:p-10">
        <span className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">
          Ambassador application
        </span>
        <h1 className="font-display mt-3 text-4xl tracking-wide">
          Apply in <span className="text-flame">30 seconds</span>
        </h1>
        <p className="mt-3 text-sm text-muted">
          Every application is reviewed by our team. Once you&apos;re
          approved, your code and link appear in your portal.
        </p>

        {message && (
          <p className="mt-6 rounded-lg border border-flame-1/40 bg-flame-1/10 px-4 py-3 text-sm text-flame-ink">
            {message}
          </p>
        )}

        <form action={applyAction} className="mt-8 flex flex-col gap-5">
          <div>
            <label htmlFor="name" className="text-sm font-medium">
              Name
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              placeholder="Jordan Rivera"
              className="mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2"
            />
          </div>

          <div>
            <label htmlFor="email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              placeholder="you@example.com"
              className="mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2"
            />
          </div>

          <div>
            <label htmlFor="instagram" className="text-sm font-medium">
              Instagram{" "}
              <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="instagram"
              name="instagram"
              type="text"
              placeholder="@yourhandle"
              className="mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2"
            />
          </div>

          <div>
            <label htmlFor="password" className="text-sm font-medium">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              placeholder="At least 8 characters"
              className="mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="text-sm font-medium">
              Confirm password
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              required
              minLength={8}
              placeholder="Type it again"
              className="mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2"
            />
          </div>

          <HumanCheck />

          <button type="submit" className="btn-flame mt-2 rounded-full px-8 py-4 text-base">
            Create my account
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          Already an ambassador?{" "}
          <Link href="/login" className="text-flame font-medium">
            Log in
          </Link>
        </p>
      </div>
    </section>
  );
}
