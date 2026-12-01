"use client";

/** Opens the browser's print dialog for the current page (no auto-print). */
export function PrintNowButton({ label }: { label: string }) {
  return (
    <button type="button" className="btn" onClick={() => window.print()}>
      {label}
    </button>
  );
}
