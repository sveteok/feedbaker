import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const clientRoot = fileURLToPath(new URL("../client/", import.meta.url));

export default defineConfig({
  root: clientRoot,
  resolve: { alias: { "@": clientRoot } },
  test: { globals: true, include: ["tests/**/*.vitest.mjs"] },
});
