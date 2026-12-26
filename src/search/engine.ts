// Motor da busca, sem nada do navegador: monta o índice, pesquisa, corta o
// trecho e marca os termos.
import MiniSearch, { type Query, type SearchResult } from "minisearch";

export interface SearchDoc {
  url: string;
  title: string;
  description: string;
  text: string;
}
export interface Segment {
  text: string;
  match: boolean;
}
export interface SearchHit {
  url: string;
  title: Segment[];
  excerpt: Segment[];
}
export interface SearchResponse {
  hits: SearchHit[];
  total: number;
  approximate: boolean;
}
export interface SearchEngine {
  search(query: string): SearchResponse;
}
export const MAX_HITS = 20;

// Tamanho do trecho e quanto ele pode variar para não cortar palavras.
const EXCERPT = 160;
const SLACK = 40;
// Acima disto não se tenta a busca aproximada: o custo cresce demais.
const MAX_FUZZY_WORDS = 20;
const MAX_FUZZY_LENGTH = 40;

const BOOST: Record<string, number> = { title: 4, description: 2, text: 1 };

// Começa por letra ou número; os acentos soltos (\p{M}) seguem na palavra. Assim
// o seletor de "⚠️Atenção" não entra nela.
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu;
// Fronteiras de camelCase: "readFile", "XMLParser" e "XMLId". O plural de uma
// sigla ("URLs") não se parte.
const CAMEL =
  /(?<=[\p{Ll}\p{N}]\p{M}*)(?=\p{Lu})|(?<=\p{Lu}\p{M}*)(?=\p{Lu}\p{M}*\p{Ll})(?!\p{Lu}\p{M}*s(?![\p{Ll}\p{M}]))/u;

// Minúsculas, sem acento e sem formas de compatibilidade ("ﬁ", "º", "ß").
const fold = (word: string) =>
  word
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replaceAll("ß", "ss")
    .replaceAll("ς", "σ");

const splitWords = (text: string): string[] => text.match(WORD) ?? [];

// No índice, camelCase entra inteiro, em partes e em cada final que começa numa
// parte, para "userNam" achar "getUserName".
function indexTokens(text: string): string[] {
  return splitWords(text).flatMap((word) => {
    const parts = word.split(CAMEL);
    if (parts.length === 1) return [word];
    const endings = parts
      .slice(1, -1)
      .map((_, i) => parts.slice(i + 1).join(""));
    return [word, ...parts, ...endings];
  });
}

interface Occurrence {
  start: number;
  end: number;
  // Os termos da consulta que este pedaço mostra.
  keys: string[];
}

// Onde os termos achados aparecem no texto original: a palavra inteira ou, se
// não, o final do camelCase ou a parte que foi achada.
function occurrences(
  text: string,
  terms: Set<string>,
  words: string[],
): Occurrence[] {
  const found: Occurrence[] = [];
  // `inner` são as partes que o pedaço cobre: os termos delas também contam.
  const add = (piece: string, start: number, inner: string[] = []) => {
    const term = fold(piece);
    if (!terms.has(term)) return false;
    const shown = [term, ...inner.map(fold)];
    const keys = words.filter((word) => shown.some((t) => t.startsWith(word)));
    found.push({
      start,
      end: start + piece.length,
      keys: keys.length ? keys : [term],
    });
    return true;
  };
  for (const match of text.matchAll(WORD)) {
    if (add(match[0], match.index)) continue;
    let start = match.index;
    const parts = match[0].split(CAMEL);
    for (const [i, part] of parts.entries()) {
      const rest = parts.slice(i);
      if (i > 0 && add(rest.join(""), start, rest)) break;
      add(part, start);
      start += part.length;
    }
  }
  return found;
}

// Os pedaços de text[from, to], com as ocorrências marcadas.
function segments(
  text: string,
  found: Occurrence[],
  from = 0,
  to = text.length,
): Segment[] {
  const result: Segment[] = [];
  const push = (start: number, end: number, match: boolean) => {
    if (end > start) result.push({ text: text.slice(start, end), match });
  };
  let at = from;
  for (const { start, end } of found) {
    if (end <= from || start >= to) continue;
    push(at, Math.max(start, from), false);
    push(Math.max(start, from), Math.min(end, to), true);
    at = Math.min(end, to);
  }
  push(at, to, false);
  return result;
}

// Onde começa a janela que mostra mais termos diferentes; no empate, a primeira.
function bestSpan(found: Occurrence[]): [number, number] {
  let best: [number, number] = [0, 0];
  let most = 0;
  for (let i = 0; i < found.length; i++) {
    const { start } = found[i];
    const keys = new Set<string>();
    let end = start;
    let j = i;
    do {
      found[j].keys.forEach((key) => keys.add(key));
      end = found[j].end;
      j++;
    } while (j < found.length && found[j].end - start <= EXCERPT);
    if (keys.size > most) {
      most = keys.size;
      best = [start, Math.min(end, start + EXCERPT)];
    }
  }
  return best;
}

// Primeira posição que serve, andando de `from` até `to` (nos dois sentidos).
function scan(from: number, to: number, ok: (at: number) => boolean) {
  const step = from <= to ? 1 : -1;
  for (let at = from; at !== to + step; at += step) {
    if (ok(at)) return at;
  }
}

// Num corte no meio da palavra, não separa o acento da letra nem parte um par
// substituto.
function wholeChar(text: string, at: number) {
  while (at > 0 && /^[\p{M}\uDC00-\uDFFF]/u.test(text.slice(at, at + 2))) at--;
  return at;
}

function excerptRange(text: string, found: Occurrence[]): [number, number] {
  if (text.length <= EXCERPT) return [0, text.length];
  const [first, last] = bestSpan(found);
  const centred = Math.round(first - (EXCERPT - (last - first)) / 2);
  let start = Math.max(0, Math.min(centred, text.length - EXCERPT));
  if (start > 0) {
    const wordStart = (at: number) => at === 0 || text[at - 1] === " ";
    const half = SLACK / 2;
    start =
      (start <= first
        ? scan(start, Math.min(first, start + half), wordStart)
        : undefined) ??
      scan(start, Math.max(0, start - half), wordStart) ??
      wholeChar(text, start);
  }
  const wanted = start + EXCERPT;
  if (wanted >= text.length) return [start, text.length];
  const wordEnd = (at: number) => at === text.length || text[at] === " ";
  const lowest = Math.max(last, wanted - SLACK);
  const end =
    (lowest <= wanted ? scan(wanted, lowest, wordEnd) : undefined) ??
    scan(wanted + 1, Math.min(text.length, wanted + SLACK), wordEnd) ??
    wholeChar(text, wanted);
  return [start, end];
}

function toHit(doc: SearchDoc, terms: Set<string>, words: string[]): SearchHit {
  // O trecho sai do texto; sem o termo nele, da descrição.
  let source = doc.text;
  let found = occurrences(source, terms, words);
  if (!found.length) {
    const inDescription = occurrences(doc.description, terms, words);
    if (inDescription.length || doc.description) {
      source = doc.description;
      found = inDescription;
    }
  }
  return {
    url: doc.url,
    title: segments(doc.title, occurrences(doc.title, terms, words)),
    excerpt: segments(source, found, ...excerptRange(source, found)),
  };
}

// Para cada palavra da consulta, o campo de maior peso em que ela aparece,
// valendo o dobro se aparece inteira. Manda na ordem; a pontuação desempata.
function rank(result: SearchResult, words: string[]) {
  const matched = Object.entries(result.match);
  let sum = 0;
  for (const word of words) {
    let best = 0;
    for (const [term, fields] of matched) {
      if (!term.startsWith(word)) continue;
      for (const field of fields) {
        best = Math.max(best, BOOST[field] * (term === word ? 2 : 1));
      }
    }
    sum += best;
  }
  return sum;
}

// As trocas de letras vizinhas: para o MiniSearch elas custam 2 erros.
function swaps(word: string): string[] {
  const letters = [...word];
  return letters.slice(1).map((letter, i) => {
    const copy = [...letters];
    copy[i] = letter;
    copy[i + 1] = letters[i];
    return copy.join("");
  });
}

// Um erro em palavras de 4 letras, dois a partir de 5.
function tolerant(word: string): Query {
  const length = [...word].length;
  if (length < 4 || length > MAX_FUZZY_LENGTH) return word;
  return {
    combineWith: "OR",
    queries: [
      { queries: [word], fuzzy: length === 4 ? 1 : 2 },
      { combineWith: "OR", queries: swaps(word) },
    ],
  };
}

export function createEngine(docs: SearchDoc[]): SearchEngine {
  const index = new MiniSearch<SearchDoc & { id: number }>({
    fields: ["title", "description", "text"],
    tokenize: indexTokens,
    processTerm: (term) => fold(term) || null,
    // Na consulta o camelCase não se parte: "readF" é o começo de "readFile".
    // As palavras já chegam separadas e dobradas: "½" vira "1⁄2", que não
    // pode ser partido de novo.
    searchOptions: { tokenize: (word) => [word], prefix: true, boost: BOOST },
  });
  index.addAll(docs.map((doc, id) => ({ ...doc, id })));

  return {
    search(query) {
      const words = [...new Set(splitWords(query).map(fold))].filter(Boolean);
      if (!words.length) return { hits: [], total: 0, approximate: false };

      let results = index
        .search({ combineWith: "AND", queries: words })
        .map((result) => ({ result, rank: rank(result, words) }))
        .sort((a, b) => b.rank - a.rank || b.result.score - a.result.score)
        .map(({ result }) => result);

      let approximate = false;
      if (!results.length && words.length <= MAX_FUZZY_WORDS) {
        results = index.search({
          combineWith: "AND",
          queries: words.map(tolerant),
        });
        approximate = results.length > 0;
      }

      return {
        hits: results
          .slice(0, MAX_HITS)
          .map((result) =>
            toHit(docs[result.id], new Set(result.terms), words),
          ),
        total: results.length,
        approximate,
      };
    },
  };
}
