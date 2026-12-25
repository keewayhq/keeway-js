import { readFileSync } from "node:fs";
import { defineConfig } from "tsup";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

const define = {
  __KEEWAY_VERSION__: JSON.stringify(pkg.version),
  __KEEWAY_POSTHOG_KEY__: JSON.stringify(process.env.KEEWAY_POSTHOG_KEY ?? ""),
};

export default defineConfig([
  {
    entry: { index: "src/index.ts", element: "src/element-entry.ts", react: "src/react.ts", server: "src/server/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    sourcemap: true,
    target: "es2020",
    define,
  },
  {
    entry: { keeway: "src/widget.ts" },
    format: ["iife"],
    outDir: "dist/widget/v1",
    outExtension: () => ({ js: ".js" }),
    minify: true,
    sourcemap: true,
    target: "es2020",
    platform: "browser",
    define,
  },
]);
