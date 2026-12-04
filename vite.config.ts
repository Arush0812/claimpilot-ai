import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (key && !key.startsWith("sb_publishable_")) {
    throw Error(
      "Use a Supabase publishable key in VITE_SUPABASE_PUBLISHABLE_KEY.",
    );
  }
  return {
    plugins: [react()],
    test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
  };
});
