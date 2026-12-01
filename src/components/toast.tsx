"use client";

import { useEffect, useState } from "react";

/**
 * A green confirmation that shows at the top of the screen for a few seconds.
 * Tap or click to close it early. Removes `clearParam` from the address bar, so
 * refreshing the page doesn't show it again.
 */
export function Toast({
  message,
  duration = 8000,
  clearParam,
}: {
  message: string;
  duration?: number;
  clearParam?: string;
}) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (clearParam) {
      const url = new URL(window.location.href);
      if (url.searchParams.has(clearParam)) {
        url.searchParams.delete(clearParam);
        // Plain history update: no navigation, so the form underneath keeps what's typed.
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
    }
    const timer = setTimeout(() => setOpen(false), duration);
    return () => clearTimeout(timer);
  }, [duration, clearParam]);

  if (!open) return null;
  return (
    <div
      className="no-print fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="toast pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl bg-stamp-green px-4 py-3 text-start font-medium text-white shadow-lg"
        style={{ ["--toast-ms" as string]: `${duration}ms` }}
      >
        <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-white/20 text-sm">
          ✓
        </span>
        <span className="flex-1">{message}</span>
        <span aria-hidden className="text-white/70 text-lg leading-none">×</span>
      </button>
    </div>
  );
}
