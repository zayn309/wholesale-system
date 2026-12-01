import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { receiptFormData } from "@/lib/receipt-form-data";
import { ReceiptForm } from "./receipt-form";
import { Toast } from "@/components/toast";

export default async function NewReceiptPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const user = await requireUser(["ASSISTANT", "MANAGER"]);
  const t = await getTranslations("receipt");
  const data = await receiptFormData();
  const userStore = data.stores.find((s) => s.id === user.locationId)?.id;
  const created = ((await searchParams).created ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);

  return (
    <div className="max-w-5xl">
      {created.length > 0 && (
        <Toast
          key={`toast-${created.join(",")}`}
          clearParam="created"
          message={
            created.length === 1
              ? t("createdNotice", { number: created[0] })
              : t("createdManyNotice", { count: created.length, numbers: created.join(" ، ") })
          }
        />
      )}
      <h1 className="text-2xl font-bold mb-6">{t("newTitle")}</h1>
      <ReceiptForm
        key={`form-${created.join(",") || "new"}`}
        {...data}
        defaultStoreId={userStore ?? data.stores[0]?.id}
        stayOnForm={user.role === "ASSISTANT"}
      />
    </div>
  );
}
