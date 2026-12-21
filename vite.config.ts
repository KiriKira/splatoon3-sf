import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { legacyCss } from "./build/legacy-css.ts";

export default defineConfig({
  plugins: [svelte(), legacyCss()],
  build: {
    outDir: "dist",
    // JS syntax is lowered for old in-app browsers (no visual change); CSS is not —
    // old browsers get a separate fallback stylesheet instead (build/legacy-css.ts).
    target: ["chrome70", "safari12", "firefox68", "edge79"],
    cssTarget: "es2022",
    assetsInlineLimit: 0,
    cssCodeSplit: false,
  },
  server: {
    proxy: { "/api": { target: "http://127.0.0.1:8787", ws: true } },
  },
});
