import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Dev only: lets phones on the LAN load the dev server (e.g. http://192.168.100.10:3000).
  // Add your PC's address via DEV_ORIGINS (comma-separated) if it changes.
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? "192.168.100.10").split(",").map((s) => s.trim()),
};

export default withNextIntl(nextConfig);
