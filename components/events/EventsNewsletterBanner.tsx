"use client";

import { useState } from "react";
import NewsletterSignupModal from "@/components/events/NewsletterSignupModal";

export default function EventsNewsletterBanner() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="card-surface relative z-10 mt-8 flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl p-5 text-center">
        <p className="text-xs font-semibold tracking-wide text-ink uppercase sm:text-sm">
          Sign up for our weekly event newsletter to stay in the loop on the WHOAdega, SH!FT & WHOA events
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn-flame rounded-full px-8 py-2.5 text-sm font-semibold tracking-wide uppercase"
        >
          Sign Up
        </button>
      </div>

      {/* Rendered outside the banner box, and it stays that way.
          The box used to carry backdrop-blur-sm, and a backdrop-filter
          ancestor creates a new containing block for position:fixed
          descendants (same category as transform/filter), which trapped
          this modal inside the banner's own bounds instead of the
          viewport. The blur went when the banner became a cream card,
          but putting the modal back inside would re-arm the same trap
          for whoever adds a filter to this box next. */}
      {open && <NewsletterSignupModal onClose={() => setOpen(false)} />}
    </>
  );
}
