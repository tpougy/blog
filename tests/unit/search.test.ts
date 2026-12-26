import { describe, expect, test } from "bun:test";
import {
  MAX_HITS,
  createEngine,
  type SearchDoc,
  type Segment,
} from "../../src/search/engine.ts";
import { EN, PT, bigCorpus, randomizer } from "../fixtures/search-corpus.ts";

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

  test("palavra de 1 ou 2 letras não tolera erro", () => {
    const docs = [doc("/a/", "Um", "git bun")];
    for (const query of ["x", "gt", "ub", "git x"]) {
      expect(urls(docs, query)).toEqual([]);
    }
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

describe("tolerância enquanto se digita", () => {
  const corpus = [...PT, ...EN];
  const alphabet = "abcdefghijklmnopqrstuvwxyz";

  // A distância escrita de outro jeito, para conferir a do motor: gera tudo o
  // que está a um erro de um começo da palavra.
  const oneError = (word: string) => {
    const all = new Set<string>();
    for (let i = 0; i <= word.length; i++) {
      all.add(word.slice(0, i) + word.slice(i + 1));
      if (i + 1 < word.length) {
        all.add(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2));
      }
      for (const letter of alphabet) {
        all.add(word.slice(0, i) + letter + word.slice(i));
        all.add(word.slice(0, i) + letter + word.slice(i + 1));
      }
    }
    return all;
  };

  // Digita letra por letra e devolve os pedaços em que o texto some.
  function losses(target: SearchDoc, typed: string) {
    const engine = createEngine([target]);
    const lost: string[] = [];
    const letters = [...typed];
    for (let n = 3; n <= letters.length; n++) {
      const piece = letters.slice(0, n).join("");
      const { hits } = engine.search(piece);
      const shown = hits.flatMap((hit) => [...hit.title, ...hit.excerpt]);
      if (!shown.some((segment) => segment.match)) lost.push(piece);
    }
    return lost;
  }

  test("palavras com erro nunca perdem o texto no meio", () => {
    for (const [typed, word] of [
      ["confguration", "configuration"],
      ["cofniguration", "configuration"],
      ["repistory", "repository"],
      ["javscript", "JavaScript"],
      ["componnents", "components"],
      ["confguracao", "configuração"],
      ["configuraçao", "configuração"],
      ["programaçãp", "programação"],
      ["asisncrona", "assíncrona"],
      ["repostiório", "repositório"],
      ["publicaão", "publicação"],
    ]) {
      const target = doc("/a/", "Um", `antes ${word} depois`);
      expect(losses(target, typed), typed).toEqual([]);
      const engine = createEngine([target]);
      const { hits, approximate } = engine.search(typed);
      expect(approximate || typed === "configuraçao", typed).toBe(true);
      expect(marked(hits[0].excerpt), typed).toEqual([word]);
    }
  });

  test("um erro em qualquer posição, em português e em inglês", () => {
    const lost: string[] = [];
    for (const word of [
      "configuration",
      "typing",
      "cache",
      "configuração",
      "introdução",
      "ação",
    ]) {
      const target = doc("/a/", "Um", word);
      const letters = [...word];
      for (let i = 0; i < letters.length; i++) {
        const [before, after] = [letters.slice(0, i), letters.slice(i + 1)];
        const typos = [
          [...before, ...after],
          [...before, "w", letters[i], ...after],
          [...before, "w", ...after],
        ];
        if (after.length) {
          typos.push([...before, after[0], letters[i], ...after.slice(1)]);
        }
        for (const typo of typos.map((all) => all.join(""))) {
          for (const piece of losses(target, typo)) {
            // Com 3 letras, a primeira precisa estar certa.
            if (i === 0 && [...piece].length === 3) continue;
            lost.push(`${piece} (${typo})`);
          }
        }
      }
    }
    expect(lost).toEqual([]);
  });

  test("de 3 a 5 letras, exatamente os que estão a um erro", () => {
    const engine = createEngine([doc("/a/", "Um", "planet")]);
    for (const n of [3, 4, 5]) {
      const near = new Set<string>();
      for (const size of [n - 1, n, n + 1]) {
        for (const one of oneError("planet".slice(0, size))) near.add(one);
      }
      const pieces = [...near].filter((piece) => piece.length === n);
      expect(pieces.length).toBeGreaterThan(50);
      for (const piece of pieces) {
        const total = n === 3 && piece[0] !== "p" ? 0 : 1;
        expect(engine.search(piece).total, piece).toBe(total);
      }
    }
    // Dois erros é demais até 5 letras, e o limite a partir de 6.
    expect(engine.search("plxxe").total).toBe(0);
    expect(engine.search("plxxet").total).toBe(1);
    expect(engine.search("pxxxet").total).toBe(0);
  });

  test("com 3 letras, a primeira precisa estar certa", () => {
    const docs = [doc("/a/", "Um", "git")];
    expect(urls(docs, "gti")).toEqual(["/a/"]);
    expect(urls(docs, "gut")).toEqual(["/a/"]);
    expect(urls(docs, "igt")).toEqual([]);
    expect(urls(docs, "fit")).toEqual([]);
  });

  test("o que não parece nada não acha nada", () => {
    const engine = createEngine(corpus);
    for (const query of ["xyzwk", "qqqqzzzz", "wvxkjq", "zzzzzzzzzzzz"]) {
      expect(engine.search(query).total, query).toBe(0);
    }
  });

  test("os mais próximos vêm antes; no empate, a ordem de sempre", () => {
    const docs = [
      doc("/longe/", "Confinuration", "nada"),
      doc("/texto/", "Um", "configuration"),
      doc("/titulo/", "Configuration", "nada"),
      doc("/comeco/", "Dois", "configurations configurations"),
    ];
    const engine = createEngine(docs);
    // "confguration" está a 1 erro de "configuration", a 2 de "confinuration".
    expect(engine.search("confguration").hits.map((hit) => hit.url)).toEqual([
      "/titulo/",
      "/texto/",
      "/comeco/",
      "/longe/",
    ]);
  });

  test("o destaque é o da palavra mais próxima de cada texto", () => {
    const text = "conto da configuration sem confirmation";
    const { hits } = createEngine([doc("/a/", "Um", text)]).search(
      "configurtion",
    );
    expect(marked(hits[0].excerpt)).toEqual(["configuration"]);
  });

  test("duas palavras, uma com erro", () => {
    const docs = [
      doc("/a/", "Um", "node configuration"),
      doc("/b/", "Dois", "configuration"),
      doc("/c/", "Tres", "node"),
    ];
    const engine = createEngine(docs);
    for (const query of ["node confguration", "confguration node"]) {
      const response = engine.search(query);
      expect(response.hits.map((hit) => hit.url)).toEqual(["/a/"]);
      expect(response.approximate).toBe(true);
      expect(marked(response.hits[0].excerpt)).toEqual([
        "node",
        "configuration",
      ]);
    }
    const typed = "node confguration";
    for (let n = 1; n <= typed.length; n++) {
      expect(urls(docs, typed.slice(0, n)), typed.slice(0, n)).toContain("/a/");
    }
  });

  test("palavras certas não mudam: nada de parecidos ao lado delas", () => {
    const docs = [
      doc("/a/", "Um", "cache"),
      doc("/b/", "Dois", "cachorro"),
      doc("/c/", "Tres", "caixa"),
    ];
    const response = createEngine(docs).search("cache");
    expect(response.hits.map((hit) => hit.url)).toEqual(["/a/"]);
    expect(response.approximate).toBe(false);
  });

  // Folga grande: o que se quer pegar aqui é o custo que explode.
  test("rápida com 100 textos de 8 KB e consultas longas", () => {
    const engine = createEngine(bigCorpus());
    for (const query of [
      "cxt",
      "cofn",
      "confguration",
      "qzxjwv",
      "confguratoin ".repeat(400),
      "x".repeat(20_000),
      "confguraton repistory javscript componnents cachw nodw typw tesw",
      Array.from({ length: 20 }, (_, i) => `cq${alphabet[i]}`).join(" "),
      Array.from({ length: 2000 }, (_, i) => `palavrq${i}`).join(" "),
    ]) {
      const start = performance.now();
      engine.search(query);
      expect(performance.now() - start, query.slice(0, 40)).toBeLessThan(250);
    }
  });
});

describe("nomes em camelCase muito longos ou ambíguos", () => {
  test("um token de 20.000 caracteres não pesa", () => {
    // Base64 de mentira, com maiúsculas e minúsculas alternadas.
    const random = randomizer(7);
    const letters =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const token = Array.from(
      { length: 20_000 },
      () => letters[random(letters.length)],
    ).join("");
    const start = performance.now();
    const engine = createEngine([
      doc("/a/", "Um", `const x = ${token} agulha`),
    ]);
    const { hits } = engine.search(token.slice(0, 12));
    expect(performance.now() - start).toBeLessThan(200);
    expect(join(hits[0].excerpt).length).toBeLessThanOrEqual(200);
    expect(engine.search("agulha").total).toBe(1);
  });

  test("os finais valem até 100 caracteres", () => {
    const name = (length: number) => `abre${"MeioFim".padEnd(length - 4, "x")}`;
    expect(name(100)).toHaveLength(100);
    // "MeioFim..." só existe como final: as partes são "Meio" e "Fim...".
    const query = "meiofim";
    const inside = createEngine([doc("/a/", "Um", name(100))]).search(query);
    expect(inside.total).toBe(1);
    expect(inside.approximate).toBe(false);
    expect(marked(inside.hits[0].excerpt)).toEqual([name(100).slice(4)]);
    expect(urls([doc("/a/", "Um", name(101))], query)).toEqual([]);
  });

  test.each([
    ["XMLIsValid", "isValid", "IsValid"],
    ["XMLIsValid", "valid", "Valid"],
    ["XMLIsValid", "xmlis", "XMLIsValid"],
    ["DBAsJSON", "asJson", "AsJSON"],
    ["DBAsJSON", "as", "AsJSON"],
    ["DBAsJSON", "json", "JSON"],
    ["URLsList", "urls", "URLsList"],
    ["URLsList", "list", "List"],
    ["parseURLs", "urls", "URLs"],
    ["parseURLsNow", "urls", "URLsNow"],
    ["parseXMLIsValid", "isvalid", "IsValid"],
    ["parseXMLIsValid", "xml", "XMLIsValid"],
  ])("%s é achado por %s, sem aproximar", (name, query, shown) => {
    const response = createEngine([doc("/a/", "Um", `usa ${name}()`)]).search(
      query,
    );
    expect(response.total).toBe(1);
    expect(response.approximate).toBe(false);
    expect(marked(response.hits[0].excerpt)).toEqual([shown]);
  });

  test("parseURLs não ganha um pedaço Ls", () => {
    expect(urls([doc("/a/", "Um", "parseURLs")], "ls")).toEqual([]);
  });
});
