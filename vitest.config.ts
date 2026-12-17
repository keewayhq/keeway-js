import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    __KEEWAY_VERSION__: JSON.stringify("0.0.0-test"),
    __KEEWAY_POSTHOG_KEY__: JSON.stringify(""),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup-open-shadow.ts"],
  },
});
