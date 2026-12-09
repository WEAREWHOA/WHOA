"use client";

import type { ReactNode } from "react";

/**
 * A submit button that asks first.
 *
 * For the handful of buttons in the portal that destroy something and
 * cannot put it back. Deleting an event removes it and everything
 * written against its id, and it sat one stray click away from Edit and
 * Unpublish with nothing in between.
 *
 * `window.confirm` rather than a modal on purpose: a modal here would
 * be a dialog, a backdrop, focus handling and an escape key, all to ask
 * one question the browser already knows how to ask. It also keeps this
 * a submit button, so the form still posts if the confirm never runs.
 */
export default function ConfirmSubmit({
  question,
  children,
  className,
  name,
  value,
}: {
  question: string;
  children: ReactNode;
  className?: string;
  name?: string;
  value?: string;
}) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      onClick={(e) => {
        if (!window.confirm(question)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
