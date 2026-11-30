"use client";

import { useEffect } from "react";

export function PrintButton({ label }: { label: string }) {
  useEffect(() => {
    // Open the print dialog straight away; the cashier came here to print.
    const id = setTimeout(() => window.print(), 300);
    return () => clearTimeout(id);
  }, []);
  return (
    <button className="btn" onClick={() => window.print()}>
      {label}
    </button>
  );
}
