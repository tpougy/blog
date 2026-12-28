// Escrever com o `astro dev` aberto, sem reiniciar o servidor. Os testes editam o
// content/ da execução, então só rodam pelo `bun run test:content` (que define
// E2E_SERVER_LOG): nunca em cima do conteúdo de verdade.
import type { APIRequestContext, Page } from "@playwright/test";
import {
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { expect, test } from "./test";

const log = process.env.E2E_SERVER_LOG!;
test.skip(!process.env.E2E_SERVER_LOG, "só pelo tests/e2e/run.sh");
// Um servidor e um content/ para todos: um teste de cada vez.
test.describe.configure({ mode: "default" });

// Com content/ sendo um link, o autor edita a pasta de destino, fora do projeto.
const file = (path: string) => join(realpathSync("content"), path);

const TEXT = "posts/pt/02-texto/article.svx";
const BOX = "components/Caixa.svelte";
const BAR = "posts/pt/03-vivo/Barra.svelte";
const NEW = "posts/pt/04-novo";

// Criar um post faz o servidor recompilar tudo: o primeiro pedido depois disso
// pode levar alguns segundos.
const rebuilt = { timeout: 15_000 };

type Save = (path: string, contents: string) => void;

// As formas comuns de um editor salvar um arquivo.
const saves: Record<string, Save> = {
  "no próprio arquivo": writeFileSync,
  "por arquivo temporário e rename": (path: string, contents: string) => {
    writeFileSync(`${path}.tmp`, contents);
    renameSync(`${path}.tmp`, path);
  },
};

const originals = new Map<string, string>();

function edit(
  path: string,
  from: string,
  to: string,
  save: Save = writeFileSync,
) {
  const target = file(path);
  const contents = readFileSync(target, "utf8");
  if (!originals.has(target)) originals.set(target, contents);
  expect(contents).toContain(from);
  save(target, contents.replace(from, to));
}

async function html(request: APIRequestContext, url: string) {
  const response = await request.get(url);
  return response.ok() ? response.text() : `status ${response.status()}`;
}

// Devolve o conteúdo ao que era, mesmo com o teste falhando, e espera o servidor
// voltar a servi-lo para o teste seguinte não pegar o estado antigo.
test.afterEach(async ({ request }) => {
  for (const [target, contents] of originals) writeFileSync(target, contents);
  originals.clear();
  rmSync(file(NEW), { recursive: true, force: true });
  await expect
    .poll(() => html(request, "/pt/posts/02-texto/"))
    .toContain("PT Text with");
  await expect
    .poll(() => html(request, "/pt/posts/03-vivo/"))
    .toMatch(/(?=[^]*>mais<)(?=[^]*menos )/);
  await expect
    .poll(() => html(request, "/pt/posts/04-novo/"))
    .toBe("status 404");
});

// Abre a página como o autor a deixa aberta: só depois de o cliente do Vite
// conectar é que uma edição chega até ela.
async function open(page: Page, url: string) {
  const connected = page.waitForEvent("console", (message) =>
    message.text().includes("[vite] connected"),
  );
  await page.goto(url);
  await connected;
}

async function hydrated(page: Page) {
  await expect(page.locator("[data-live][data-hydrated]")).toBeVisible();
}

for (const [how, save] of Object.entries(saves)) {
  test(`editar o texto atualiza a página aberta: ${how}`, async ({ page }) => {
    await open(page, "/pt/posts/02-texto/");
    const article = page.locator("article");
    await expect(article).toContainText("PT Text with");
    // Duas vezes: depois da primeira o arquivo ainda tem de ser observado.
    edit(TEXT, "PT Text with", "PT Primeira edição com", save);
    await expect(article).toContainText("PT Primeira edição com");
    edit(TEXT, "PT Primeira edição com", "PT Segunda edição com", save);
    await expect(article).toContainText("PT Segunda edição com");
  });
}

test("um post criado aparece e um apagado some", async ({ page, request }) => {
  const url = "/pt/posts/04-novo/";
  const link = `href="${url}"`;
  expect(await html(request, url)).toBe("status 404");
  expect(await html(request, "/pt/posts/")).not.toContain(link);
  // Com o servidor já tendo servido um post interativo, como no uso.
  await open(page, "/pt/posts/03-vivo/");
  await hydrated(page);

  mkdirSync(file(NEW));
  writeFileSync(
    file(`${NEW}/article.svx`),
    `---
title: "Post novo"
description: "Criado com o servidor aberto"
date: "Mar 25 2024"
lang: "pt"
---

<script>
  let cliques = $state(0);
</script>

<button class="novo" onclick={() => cliques++}>novo {cliques}</button>
`,
  );
  await expect.poll(() => html(request, url), rebuilt).toContain("novo 0");
  await expect.poll(() => html(request, "/pt/posts/"), rebuilt).toContain(link);
  // O código do post novo também chega ao navegador.
  await page.goto(url);
  await hydrated(page);
  await page.click(".novo");
  await expect(page.locator(".novo")).toHaveText("novo 1");

  // Apagado com o autor já fora da página dele.
  await page.goto("/pt/posts/");
  rmSync(file(NEW), { recursive: true });
  await expect.poll(() => html(request, url)).toBe("status 404");
  await expect.poll(() => html(request, "/pt/posts/")).not.toContain(link);
  // Os outros posts seguem abrindo, inclusive no navegador.
  await page.goto("/pt/posts/03-vivo/");
  await hydrated(page);
});

for (const [path, selector, from, to] of [
  [BOX, ".caixa", "menos ", "tirar "],
  [BAR, ".mais", ">mais<", ">somar<"],
]) {
  test(`editar ${path} muda o post aberto`, async ({ page }) => {
    await open(page, "/pt/posts/03-vivo/");
    await hydrated(page);
    const button = page.locator(selector);
    edit(path, from, to);
    await expect(button).toContainText(to.replace(/[<> ]/g, ""));
    // Segue interativo: cada um dos dois botões muda a taxa, e com ela o total.
    await hydrated(page);
    const total = page.locator("article .total");
    await page.locator(".taxa").fill("5");
    await expect(total).toHaveText("1796");
    await page.click(".mais");
    await expect(total).toHaveText("2012");
    await page.click(".caixa");
    await expect(total).toHaveText("1796");
  });
}

// Uma chave sem fechar.
test("um erro de sintaxe aparece no terminal, não derruba os outros posts e, corrigido, a página volta", async ({
  page,
  pageErrors,
  request,
}) => {
  await open(page, "/pt/posts/02-texto/");
  const before = readFileSync(log, "utf8").length;
  edit(TEXT, "PT Text with", "PT { Text with");
  await expect
    .poll(() => readFileSync(log, "utf8").slice(before))
    .toMatch(/posts\/pt\/02-texto\/article\.svx:\d+:\d+ Expected token/);
  await expect(page.locator("vite-error-overlay")).toBeAttached();
  // Os outros posts abrem, no mesmo idioma e no outro, também os interativos.
  for (const url of [
    "/pt/posts/01-getting-started/",
    "/pt/posts/03-vivo/",
    "/en/posts/02-texto/",
    "/en/posts/03-vivo/",
  ]) {
    await expect.poll(() => html(request, url), url).toContain("<article");
  }
  // Em outra aba, com o JavaScript funcionando. O Vite manda o aviso do erro a
  // todas as abas, e ele pode cobrir a página: o clique é disparado direto.
  const other = await page.context().newPage();
  await other.goto("/pt/posts/03-vivo/");
  await hydrated(other);
  await other.locator(".mais").dispatchEvent("click");
  await expect(other.locator("article .total")).toHaveText("2012");
  await expect(other.locator(".barra")).toHaveCSS("height", "14px");
  await expect(other.locator(".caixa")).toHaveCSS("color", "rgb(1, 2, 3)");
  await other.close();
  edit(TEXT, "PT { Text with", "PT Texto corrigido com");
  await expect(page.locator("article")).toContainText("PT Texto corrigido com");
  // Com o post quebrado, a página aberta pode falhar ao baixar o código dele.
  const expected = "Failed to fetch dynamically imported module";
  const others = pageErrors.filter((error) => !error.startsWith(expected));
  pageErrors.splice(0, pageErrors.length, ...others);
});
