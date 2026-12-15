import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  experimental: {
    // Keep visited pages in the browser's router cache for a short while, so going back and
    // forward shows them at once instead of asking the server again. Saving something calls
    // router.refresh(), which still refreshes the page right away.
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  compiler: {
    // Strip debug console.log calls from production bundles (keeps error/warn)
    removeConsole:
      process.env.NODE_ENV === "production" ? { exclude: ["error", "warn"] } : false,
  },
};

export default withNextIntl(nextConfig);
