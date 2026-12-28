import { describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { extractDoc } from "../../src/search/extract.ts";
import searchIndex from "../../src/search/integration.ts";

const page = (body: string, head = "") =>
  `<!doctype html><html><head><title>Aba</title>${head}</head><body><header><a>fora</a></header><main><div data-search-body="true">${body}</div></main><footer>rodapé</footer></body></html>`;
const textOf = (body: string) => extractDoc(page(body), "/x/")!.text;

describe("extractDoc", () => {
  test("sem data-search-body não há documento", () => {
    expect(
      extractDoc("<html><body><h1>404</h1><p>x</p></body></html>", "/404/"),
    ).toBeNull();
  });

  test("endereço, título do h1 sem repetir no texto, e descrição", () => {
    const html = page(
      "<h1>Meu <code>título</code></h1><p>Corpo.</p>",
      "<meta name='description' content='Resumo &amp; mais'>",
    );
    expect(extractDoc(html, "/pt/posts/a/")).toEqual({
      url: "/pt/posts/a/",
      title: "Meu título",
      description: "Resumo & mais",
      text: "Corpo.",
    });
  });

  test("só entra o que está em data-search-body", () => {
    expect(textOf("<p>dentro</p>")).toBe("dentro");
  });

  test("ficam de fora voltar, data, números, rótulos, botões e scripts", () => {
    const text = textOf(
      [
        "<div data-search-ignore><a>Voltar</a></div>",
        "<span data-search-ignore>15 de nov.</span>",
        "<pre class='twinkleplop'><code><span class='l'><span class='ln'>1</span>um</span></code></pre>",
        "<div class='expressive-code'><div class='gutter'><div class='ln'>7</div></div><div class='copy'><div aria-live='polite'>Copiado</div><button data-code='x'><div></div></button></div><span class='sr-only'>Terminal</span></div>",
        "<button>clique</button>",
        "<script>var a = 1;</script>",
        "<style>p { color: red }</style>",
        "<p class='copy'>texto</p>",
      ].join(""),
    );
    expect(text).toBe("um texto");
  });

  test("marcação dentro da palavra não a separa", () => {
    expect(
      textOf("<p><b>con</b>fig <span>a</span><em>b</em> c<!-- -->d</p>"),
    ).toBe("config ab cd");
  });

  test("blocos, células e linhas de código vizinhos ganham um espaço", () => {
    expect(textOf("<p>um</p><p>dois</p><ul><li>três</li><li>4</li></ul>")).toBe(
      "um dois três 4",
    );
    expect(
      textOf(
        "<table><tr><th>A</th><th>B</th></tr><tr><td>c</td><td>d</td></tr></table>",
      ),
    ).toBe("A B c d");
    expect(
      textOf(
        "<pre><code><span class='l'>x</span><span class='l'>y</span></code></pre>",
      ),
    ).toBe("x y");
    expect(
      textOf(
        "<pre><code><div class='ec-line'><div class='code'>z</div></div><div class='ec-line'><div class='code'>w</div></div></code></pre>",
      ),
    ).toBe("z w");
    expect(
      textOf("um<br>dois<figure><figcaption>t</figcaption></figure>três"),
    ).toBe("um dois t três");
  });

  test("o que sai não cola os vizinhos", () => {
    expect(
      textOf("um<button>x</button>dois<span data-search-ignore>y</span>três"),
    ).toBe("um dois três");
    expect(textOf("a<script>1</script>b<style>i{}</style>c")).toBe("a b c");
    expect(
      textOf("<select><option>um</option><option>dois</option></select>"),
    ).toBe("um dois");
    expect(textOf("<label>a</label><textarea>b</textarea>c")).toBe("a b c");
  });

  test("número de linha e texto de leitor de tela não partem a linha", () => {
    expect(
      textOf(
        "<p>con<span class='ln'>1</span>fi<span class='sr-only'>x</span>g</p>",
      ),
    ).toBe("config");
  });

  test("entidades e espaços", () => {
    expect(
      textOf("<p>  a &lt; b &amp;&amp;\n\n c&nbsp;d co&shy;mum </p>"),
    ).toBe("a < b && c d comum");
  });
});

describe("searchIndex", () => {
  function site(files: Record<string, string>) {
    const out = mkdtempSync(join(tmpdir(), "busca-"));
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(out, name)), { recursive: true });
      writeFileSync(join(out, name), content);
    }
    return out;
  }
  // Chama os ganchos como o Astro chamaria.
  function hooksFor(out: string) {
    const hooks = searchIndex().hooks as unknown as Record<
      string,
      (arg: object) => unknown
    >;
    const dir = pathToFileURL(`${out}/`);
    hooks["astro:config:done"]({ config: { outDir: dir } });
    return { hooks, dir };
  }

  test("grava um índice por idioma, em ordem de endereço", async () => {
    const out = site({
      "pt/posts/b/index.html": page("<h1>B</h1>dois"),
      "pt/posts/a/index.html": page("<h1>A</h1>um"),
      "pt/404.html": "<p>nada</p>",
      "en/projects/c/index.html": page("<h1>C</h1>three"),
      "index.html": page("raiz"),
    });
    const { hooks, dir } = hooksFor(out);
    await hooks["astro:build:done"]({ dir, logger: { info() {} } });
    const read = (lang: string) =>
      JSON.parse(readFileSync(join(out, `search/${lang}.json`), "utf-8"));
    expect(read("pt").map((d: { url: string }) => d.url)).toEqual([
      "/pt/posts/a/",
      "/pt/posts/b/",
    ]);
    expect(read("en")).toEqual([
      {
        url: "/en/projects/c/",
        title: "C",
        description: "",
        text: "three",
      },
    ]);
    rmSync(out, { recursive: true });
  });

  test("no dev, serve o índice do último build, ou 404", async () => {
    const out = site({ "search/pt.json": "[1]" });
    const { hooks } = hooksFor(out);
    type Middleware = (req: object, res: object, next: () => void) => unknown;
    let middleware!: Middleware;
    hooks["astro:server:setup"]({
      server: { middlewares: { use: (fn: Middleware) => (middleware = fn) } },
    });
    async function get(url: string) {
      const result = { status: 200, body: "", passed: false };
      const res = {
        set statusCode(code: number) {
          result.status = code;
        },
        setHeader() {},
        end: (body = "") => (result.body = String(body)),
      };
      await middleware({ url }, res, () => (result.passed = true));
      return result;
    }
    expect((await get("/search/pt.json?t=1")).body).toBe("[1]");
    expect((await get("/search/en.json")).status).toBe(404);
    expect((await get("/pt/search")).passed).toBe(true);
    expect((await get("/search/../pt.json")).passed).toBe(true);
    rmSync(out, { recursive: true });
  });
});
