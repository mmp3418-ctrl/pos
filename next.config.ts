import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

import { resolveSupabaseEnv } from "./src/lib/env";

const supabaseEnv = resolveSupabaseEnv(process.env);

const nextConfig: NextConfig = {
  env: supabaseEnv.vars,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
        ],
      },
    ];
  },
};

export default function config(phase: string): NextConfig {
  if (supabaseEnv.missing.length > 0 && (phase === PHASE_PRODUCTION_BUILD || phase === PHASE_DEVELOPMENT_SERVER)) {
    console.warn(
      `Missing ${supabaseEnv.missing.join(" and ")}. Set these in .env.local or the hosting environment and rebuild.`,
    );
  }
  return nextConfig;
}
