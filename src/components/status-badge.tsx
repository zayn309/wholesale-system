import { getTranslations } from "next-intl/server";
import type { ReceiptStatus } from "@prisma/client";

const TONE: Record<ReceiptStatus, string> = {
  PENDING_PAYMENT: "text-amber border-amber",
  PAID: "text-stamp border-stamp",
  COLLECTING: "text-ink border-ink-soft",
  AT_LOADING: "text-ink border-ink-soft",
  MISMATCH: "text-stamp-red border-stamp-red",
  LOADED: "bg-stamp-green text-white border-stamp-green", // finished: stands out in lists
  CANCELLED: "text-ink-soft border-rule line-through",
  VOIDED: "text-ink-soft border-rule line-through",
};

export async function StatusBadge({ status }: { status: ReceiptStatus }) {
  const t = await getTranslations("status");
  return (
    <span className={`inline-block rounded-full border px-3 py-0.5 text-sm font-medium ${TONE[status]}`}>
      {t(status)}
    </span>
  );
}
