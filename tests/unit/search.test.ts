import { describe, expect, test } from "bun:test";
import {
  MAX_HITS,
  createEngine,
  type SearchDoc,
  type Segment,
} from "../../src/search/engine.ts";
import { EN, PT } from "../fixtures/search-corpus.ts";

const join = (segments: Segment[]) => segments.map((s) => s.text).join("");
const marked = (segments: Segment[]) =>
  segments.filter((s) => s.match).map((s) => s.text.normalize("NFC"));

function doc(url: string, title: string, text: string, description = "") {
  return { url, title, description, text };
}

const urls = (docs: SearchDoc[], query: string) =>
  createEngine(docs)
    .search(query)
    .hits.map((hit) => hit.url);

// "Palavra" definida aqui, sem usar nada do motor.
const words = (d: SearchDoc) =>
  `${d.title} ${d.description} ${d.text}`
    .normalize("NFC")
    .match(/[\p{L}\p{N}]+/gu)!;
const plain = (word: string) =>
  word
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

describe.each([
  ["português", PT],
  ["inglês", EN],
])("todo começo de palavra acha o texto (%s)", (_, corpus) => {
  test("para cada palavra, de 1 letra até a palavra inteira", () => {
    expect(corpus.length).toBeGreaterThanOrEqual(10);
    expect(corpus.length).toBeLessThanOrEqual(MAX_HITS);
    const holders = new Map<string, string[]>();
    for (const d of corpus) {
      for (const word of new Set(words(d))) {
        holders.set(word, [...(holders.get(word) ?? []), d.url]);
      }
    }
    const engine = createEngine(corpus);
    const found = new Map<string, Set<string>>();
    const lost: string[] = [];
    for (const [word, expected] of holders) {
      const letters = [...word];
      for (let n = 1; n <= letters.length; n++) {
        const prefix = letters.slice(0, n).join("");
        // Como escrito, sem acento, em maiúsculas e com acento decomposto.
        for (const query of new Set([
          prefix,
          plain(prefix),
          prefix.toUpperCase(),
          prefix.normalize("NFD"),
        ])) {
          if (!found.has(query)) {
            const response = engine.search(query);
            if (response.approximate) lost.push(`${query} (aproximada)`);
            for (const hit of response.hits) {
              if (![...hit.title, ...hit.excerpt].some((s) => s.match)) {
                lost.push(`${query} sem destaque em ${hit.url}`);
              }
            }
            found.set(query, new Set(response.hits.map((hit) => hit.url)));
          }
          for (const url of expected) {
            if (!found.get(query)!.has(url)) lost.push(`${query} -> ${url}`);
          }
        }
      }
    }
    expect(lost).toEqual([]);
  });
});

describe("consulta", () => {
  test("acento e maiúscula não importam, nos dois sentidos", () => {
    const docs = [doc("/a/", "Um", "uma ação"), doc("/b/", "Dois", "nada")];
    for (const query of ["acao", "AÇÃO", "ação".normalize("NFD")]) {
      expect(urls(docs, query)).toEqual(["/a/"]);
    }
    const bare = [doc("/c/", "Tres", "sem acao aqui")];
    expect(urls(bare, "ação")).toEqual(["/c/"]);
  });

  test("código: caminho e camelCase", () => {
    expect(urls(PT, "consts")).toContain(PT[0].url);
    expect(urls(PT, "src/consts.ts")).toEqual([PT[0].url]);
    for (const query of ["file", "readfile", "readFile", "readF"]) {
      expect(urls(PT, query)).toContain(PT[1].url);
    }
    expect(urls(PT, "parser")).toContain(PT[11].url);
    expect(urls(PT, "user")).toContain(PT[10].url);
  });

  test("duas palavras precisam aparecer as duas", () => {
    const docs = [
      doc("/a/", "Um", "alfa beta"),
      doc("/b/", "Dois", "alfa"),
      doc("/c/", "Tres", "beta"),
    ];
    expect(urls(docs, "alfa beta")).toEqual(["/a/"]);
    expect(urls(docs, "alf bet")).toEqual(["/a/"]);
  });

  test("título na frente do texto", () => {
    const docs = [
      doc("/texto/", "Outra coisa", "cache cache cache cache"),
      doc("/titulo/", "Sobre cache", "um texto qualquer"),
    ];
    expect(urls(docs, "cache")).toEqual(["/titulo/", "/texto/"]);
    expect(urls(docs, "cac")).toEqual(["/titulo/", "/texto/"]);
  });

  test("palavra inteira na frente de começo de palavra", () => {
    const docs = [
      doc("/comeco/", "Um", "report report report report report"),
      doc("/inteira/", "Dois", "um repo entre muitas outras palavras soltas"),
      doc("/nada/", "Tres", "nada"),
    ];
    expect(urls(docs, "repo")).toEqual(["/inteira/", "/comeco/"]);
  });

  test("erros de digitação acham, avisando que é aproximado", () => {
    for (const [query, url] of [
      ["configuraton", EN[0].url],
      ["cofniguration", EN[0].url],
      ["reop", EN[3].url],
    ]) {
      const corpus = url.startsWith("/pt/") ? PT : EN;
      const response = createEngine(corpus).search(query);
      expect(response.hits.map((hit) => hit.url)).toContain(url);
      expect(response.approximate).toBe(true);
    }
    const response = createEngine(EN).search("cofniguration");
    const hit = response.hits[0];
    expect(marked(hit.excerpt).concat(marked(hit.title))).toContain(
      "configuration",
    );
  });

  test("com duas palavras, o erro numa não solta a outra", () => {
    const docs = [
      doc("/a/", "Um", "node repo"),
      doc("/b/", "Dois", "repo"),
      doc("/c/", "Tres", "node"),
    ];
    const response = createEngine(docs).search("node reop");
    expect(response.hits.map((hit) => hit.url)).toEqual(["/a/"]);
    expect(response.approximate).toBe(true);
  });

  test("palavra de 3 letras não tolera erro", () => {
    expect(urls([doc("/a/", "Um", "git")], "gti")).toEqual([]);
  });

  test("resultado exato não é aproximado, e nada achado também não", () => {
    const engine = createEngine(PT);
    expect(engine.search("repo").approximate).toBe(false);
    expect(engine.search("qqqqzzzz")).toEqual({
      hits: [],
      total: 0,
      approximate: false,
    });
  });

  test("vazia ou só pontuação não acha nada", () => {
    const engine = createEngine(PT);
    for (const query of ["", "   ", "...", "(.*", "<> -- !?", "\u0301"]) {
      expect(engine.search(query)).toEqual({
        hits: [],
        total: 0,
        approximate: false,
      });
    }
  });

  test("consultas hostis não quebram", () => {
    const engine = createEngine(PT);
    for (const query of [
      "<img src=x onerror='alert(1)'>",
      "(.*",
      "[a-z]+$",
      "a".repeat(5000),
      "abc ".repeat(1250),
      Array.from({ length: 1000 }, (_, i) => `x${i}y`).join(" "),
      "__proto__",
      "constructor toString",
    ]) {
      expect(() => engine.search(query)).not.toThrow();
    }
    expect(engine.search("constructor toString").total).toBeGreaterThan(0);
  });
});

describe("trecho e destaque", () => {
  const filler = (n: number) =>
    Array.from({ length: n }, (_, i) => `palavra${i}`).join(" ");
  const excerptOf = (d: SearchDoc, query: string) =>
    createEngine([d]).search(query).hits[0].excerpt;

  // 160 ± 40, sem cortar palavra no começo nem no fim.
  function expectWindow(text: string, excerpt: Segment[]) {
    const shown = join(excerpt);
    expect(shown.length).toBeGreaterThanOrEqual(120);
    expect(shown.length).toBeLessThanOrEqual(200);
    const at = text.indexOf(shown);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at === 0 || text[at - 1] === " ").toBe(true);
    const end = at + shown.length;
    expect(end === text.length || text[end] === " ").toBe(true);
  }

  test("em volta do termo, no começo, no meio e no fim", () => {
    for (const text of [
      `agulha ${filler(80)}`,
      `${filler(40)} agulha ${filler(40)}`,
      `${filler(80)} agulha`,
    ]) {
      const excerpt = excerptOf(doc("/a/", "Um", text), "agu");
      expect(marked(excerpt)).toEqual(["agulha"]);
      expectWindow(text, excerpt);
    }
  });

  test("texto curto vai inteiro", () => {
    const excerpt = excerptOf(doc("/a/", "Um", "uma agulha só"), "agulha");
    expect(join(excerpt)).toBe("uma agulha só");
  });

  test("a janela com mais termos diferentes; no empate, a primeira", () => {
    const best = `alfa ${filler(40)} alfa alfa alfa ${filler(40)} alfa vizinho beta ${filler(40)}`;
    const excerpt = excerptOf(doc("/a/", "Um", best), "alfa beta");
    expect(join(excerpt)).toContain("alfa vizinho beta");

    const tie = `primeiro alfa ${filler(40)} segundo alfa ${filler(40)}`;
    expect(join(excerptOf(doc("/a/", "Um", tie), "alfa"))).toContain(
      "primeiro alfa",
    );
  });

  test("acentos decompostos não deslocam o destaque", () => {
    const text =
      `${filler(30)} não há ação sem reação, só atenção ${filler(30)}`.normalize(
        "NFD",
      );
    const excerpt = excerptOf(doc("/a/", "Um", text), "acao atenc");
    expect(marked(excerpt)).toEqual(["ação", "atenção"]);
    expectWindow(text, excerpt);
    // O pedaço destacado é o do texto original, com os acentos soltos.
    expect(excerpt.find((s) => s.match)!.text).toBe("ação".normalize("NFD"));
  });

  test("começo de palavra destaca a palavra; parte de camelCase, a parte", () => {
    const d = doc("/a/", "Um", "use readFile e releia");
    expect(marked(excerptOf(d, "re"))).toEqual(["readFile", "releia"]);
    expect(marked(excerptOf(d, "fi"))).toEqual(["File"]);
    expect(marked(excerptOf(d, "readf"))).toEqual(["readFile"]);
  });

  test("título: os pedaços juntos são o título exato", () => {
    for (const title of [
      "Ação, reação e <b>readFile</b>",
      "  Espaços  e pontos... ",
      "Introdução".normalize("NFD"),
    ]) {
      const engine = createEngine([
        doc("/a/", title, "acao introducao espaco"),
      ]);
      for (const query of ["acao", "introducao", "espaco"]) {
        const hit = engine.search(query).hits[0];
        expect(join(hit.title)).toBe(title);
      }
    }
    const hit = createEngine([doc("/a/", "Ação e reação", "x")]).search("acao");
    expect(marked(hit.hits[0].title)).toEqual(["Ação"]);
  });

  test("termo só no título ou na descrição ainda tem trecho", () => {
    const d = doc("/a/", "Agulha", filler(80), "Sobre o palheiro.");
    expect(join(excerptOf(d, "agulha"))).toBe("Sobre o palheiro.");
    expect(marked(excerptOf(d, "palheiro"))).toEqual(["palheiro"]);
    const bare = doc("/a/", "Agulha", filler(80));
    expectWindow(bare.text, excerptOf(bare, "agulha"));
  });

  test("palavra maior que a janela não estoura o trecho", () => {
    const text = `${filler(30)} agulha${"x".repeat(500)} ${filler(30)}`;
    const excerpt = excerptOf(doc("/a/", "Um", text), "agulha");
    expect(excerpt.some((s) => s.match)).toBe(true);
    expect(join(excerpt).length).toBeLessThanOrEqual(200);
    expect(join(excerpt).length).toBeGreaterThanOrEqual(120);
  });
});

test("no máximo MAX_HITS cartões, com o total inteiro", () => {
  const docs = Array.from({ length: 33 }, (_, i) =>
    doc(`/${i}/`, `Texto ${i}`, "comum"),
  );
  const response = createEngine(docs).search("comum");
  expect(MAX_HITS).toBe(20);
  expect(response.hits).toHaveLength(MAX_HITS);
  expect(response.total).toBe(33);
});

describe("camelCase: completar a partir de qualquer parte", () => {
  // Fronteiras marcadas à mão, sem a regra do motor.
  const names = [
    "get|User|Name",
    "XML|Http|Request",
    "HTML|Input|Element",
    "use|Effect|Once",
    "on|Click|Outside",
    "get|Element|By|Id",
    "parse|XML|Id",
    "is|A|Valid|Token",
    "to|JSON|String",
    "s3|Client|Config",
  ];

  test("todo começo de cada trecho que abre numa fronteira acha o texto", () => {
    const lost: string[] = [];
    for (const marked of names) {
      const parts = marked.split("|");
      const name = parts.join("");
      const engine = createEngine([doc("/a/", "Um", `chame ${name}() aqui`)]);
      for (let i = 0; i < parts.length; i++) {
        const letters = [...parts.slice(i).join("")];
        for (let n = 1; n <= letters.length; n++) {
          const query = letters.slice(0, n).join("");
          const response = engine.search(query);
          if (response.approximate || !response.total) lost.push(query);
        }
      }
    }
    expect(lost).toEqual([]);
  });

  test("o destaque vai da parte achada até o fim do nome", () => {
    const d = doc("/a/", "Um", "chame getUserName() aqui");
    for (const query of ["userNam", "user", "user name"]) {
      expect(marked(createEngine([d]).search(query).hits[0].excerpt)).toEqual([
        "UserName",
      ]);
    }
    expect(marked(createEngine([d]).search("name").hits[0].excerpt)).toEqual([
      "Name",
    ]);
  });

  test("os termos dentro do trecho do nome contam para a janela", () => {
    const filler = Array.from({ length: 40 }, (_, i) => `palavra${i}`).join(
      " ",
    );
    const text = `user ${filler} getUserName ${filler}`;
    const hit = createEngine([doc("/a/", "Um", text)]).search("user name");
    expect(join(hit.hits[0].excerpt)).toContain("getUserName");
  });

  test("plural de sigla não se parte", () => {
    expect(urls([doc("/a/", "Um", "duas URLs")], "ls")).toEqual([]);
  });
});

describe("caracteres de compatibilidade e símbolos", () => {
  test.each([
    ["fim", "o ﬁm"],
    ["1o", "o 1º lugar"],
    ["strasse", "na Straße"],
    ["Straß", "na STRASSE"],
    ["½", "só ½ xícara"],
    ["atencao", "⚠️Atenção"],
  ])("%s acha %s, sem aproximar", (query, text) => {
    const response = createEngine([doc("/a/", "Um", text)]).search(query);
    expect(response.total).toBe(1);
    expect(response.approximate).toBe(false);
  });

  test("o destaque fica no texto original", () => {
    const excerpt = (text: string, query: string) =>
      createEngine([doc("/a/", "Um", text)]).search(query).hits[0].excerpt;
    for (const [text, query, shown] of [
      ["o ﬁm da Straße ⚠️Atenção 1º", "fim", "ﬁm"],
      ["o ﬁm da Straße ⚠️Atenção 1º", "strass", "Straße"],
      ["o ﬁm da Straße ⚠️Atenção 1º", "aten", "Atenção"],
      ["o ﬁm da Straße ⚠️Atenção 1º", "1o", "1º"],
    ]) {
      const segments = excerpt(text, query);
      expect(join(segments)).toBe(text);
      expect(segments.filter((s) => s.match).map((s) => s.text)).toEqual([
        shown,
      ]);
    }
  });
});
