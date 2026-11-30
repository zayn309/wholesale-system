import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { receiptFormData } from "@/lib/receipt-form-data";
import { ReceiptForm } from "./receipt-form";

export default async function NewReceiptPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const user = await requireUser(["ASSISTANT", "MANAGER"]);
  const t = await getTranslations("receipt");
  const data = await receiptFormData();
  const userStore = data.stores.find((s) => s.id === user.locationId)?.id;
  const created = Number((await searchParams).created) || null;

  return (
    <div className="max-w-5xl">
      {created && (
        <p role="status" className="mb-4 rounded-lg border border-stamp-green bg-sheet px-4 py-3 text-stamp-green font-medium">
          {t("createdNotice", { number: created })}
        </p>
      )}
      <h1 className="text-2xl font-bold mb-6">{t("newTitle")}</h1>
      <ReceiptForm
        key={created ?? "new"}
        {...data}
        defaultStoreId={userStore ?? data.stores[0]?.id}
        stayOnForm={user.role === "ASSISTANT"}
      />
    </div>
  );
}
