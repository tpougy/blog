import { defineConfig } from "@playwright/test";

// Roda contra o dist/ já gerado: faça `bun run build` antes.
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4321" },
  webServer: {
    // --ignore-lock mantém o preview em primeiro plano: sem ele o Astro manda o
    // servidor para segundo plano quando detecta um agente de IA.
    command: "bun astro preview --port 4321 --ignore-lock",
    url: "http://localhost:4321/pt/",
  },
});
