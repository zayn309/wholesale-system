"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  // Longest matching prefix wins, so /receipts/new doesn't also light up /receipts.
  const active = items
    .filter((i) => path === i.href || path.startsWith(i.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav className="flex md:flex-col gap-1 overflow-x-auto px-3 pb-3 md:pb-0">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={active === i.href ? "page" : undefined}
          className="whitespace-nowrap rounded-md px-3 py-2 text-ink-soft hover:text-ink hover:bg-sheet aria-[current=page]:bg-ink aria-[current=page]:text-white"
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
