import { getRequestConfig } from "next-intl/server";
import messages from "../../messages/ar.json";

// The system is Arabic only (decided 2026-12-01). All UI text lives in messages/ar.json.
export default getRequestConfig(async () => ({ locale: "ar", messages }));
