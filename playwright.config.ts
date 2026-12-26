import { defineConfig } from "@playwright/test";

// Roda contra o dist/ já gerado: faça `bun run build` antes. Com E2E_SERVER=dev,
// roda contra o servidor de desenvolvimento.
const server = process.env.E2E_SERVER === "dev" ? "dev" : "preview";
// Cópia da saída do servidor num arquivo, para o dev.spec.ts conferir.
const log = process.env.E2E_SERVER_LOG;
const copy = log ? ` 2>&1 | tee "${log}"` : "";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4321" },
  webServer: {
    // --ignore-lock mantém o servidor em primeiro plano: sem ele o Astro manda
    // para segundo plano quando detecta um agente de IA.
    command: `bun astro ${server} --port 4321 --ignore-lock${copy}`,
    url: "http://localhost:4321/pt/",
  },
});
