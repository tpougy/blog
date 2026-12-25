// Capturas de tela inteira do site gerado em dist/.
//   node tests/e2e/screenshots.mjs <pasta> [pasta-de-referência]
// Com a segunda pasta, compara pixel a pixel e sai com erro se algo mudou.
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const [outDir, refDir] = process.argv.slice(2);
if (!outDir) {
  console.error("uso: screenshots.mjs <pasta> [pasta-de-referência]");
  process.exit(2);
}

const port = 4322;
const origin = `http://localhost:${port}`;
const paths = [
  "",
  "blog/",
  "blog/01-getting-started/",
  "projects/",
  "projects/project-1/",
];

async function pixels(file) {
  return sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

async function compare(name) {
  const a = await pixels(join(refDir, name));
  const b = await pixels(join(outDir, name));
  const size = ({ info }) => `${info.width}x${info.height}`;
  if (size(a) !== size(b)) return `tamanho ${size(a)} -> ${size(b)}`;
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data.readUInt32LE(i) !== b.data.readUInt32LE(i)) changed++;
  }
  return changed;
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${origin}/pt/`)).ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("o servidor de preview não respondeu");
}

await mkdir(outDir, { recursive: true });
const server = spawn(
  "node_modules/.bin/astro",
  ["preview", "--port", String(port), "--ignore-lock"],
  { stdio: "ignore", detached: true },
);
let browser;
let different = 0;
try {
  await waitForServer();
  browser = await chromium.launch();
  for (const width of [390, 1280]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
      });
      await context.route(
        (url) => url.hostname !== "localhost",
        (route) => route.abort(),
      );
      await context.route("https://cusdis.com/**", (route) =>
        route.fulfill({
          json: { data: { data: [], pageCount: 0 } },
          headers: { "access-control-allow-origin": "*" },
        }),
      );
      const page = await context.newPage();
      for (const lang of ["pt", "en"]) {
        for (const path of paths) {
          await page.goto(`${origin}/${lang}/${path}`, {
            waitUntil: "networkidle",
          });
          await page.waitForFunction(() =>
            [...document.querySelectorAll(".animate")].every((el) =>
              el.classList.contains("show"),
            ),
          );
          if (path === "blog/01-getting-started/") {
            await page.locator('footer a[href="https://cusdis.com"]').waitFor();
          }
          await page.addStyleTag({
            content: "*{transition:none!important;animation:none!important}",
          });
          // Os ícones line-md animam via SMIL, que o CSS não desliga. Cada SVG é
          // trocado por uma cópia já parada no fim, desenhada de uma vez só: o
          // original guarda o antialiasing dos quadros intermediários.
          await page.evaluate(async () => {
            for (const original of document.querySelectorAll("svg")) {
              const svg = original.cloneNode(true);
              original.replaceWith(svg);
              svg.pauseAnimations();
              svg.setCurrentTime(10);
            }
            await document.fonts.ready;
          });
          const slug = path.replaceAll("/", "_") || "home_";
          const name = `${lang}_${slug}${width}_${theme}.png`;
          await page.screenshot({
            path: join(outDir, name),
            fullPage: true,
            animations: "disabled",
          });
          if (refDir) {
            const result = await compare(name);
            if (result !== 0) different++;
            console.log(`${name}: ${result}`);
          }
        }
      }
      await context.close();
    }
  }
} finally {
  await browser?.close();
  process.kill(-server.pid);
}
if (refDir) console.log(`${different} captura(s) com diferença`);
process.exitCode = different ? 1 : 0;
