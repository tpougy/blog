// Motor da busca, sem nada do navegador: monta o índice, pesquisa, corta o
// trecho e marca os termos.
import MiniSearch, { type SearchResult } from "minisearch";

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
// Acima disto o nome não ganha os finais, que somam o quadrado do tamanho: seria
// um token em base64, não um nome.
const MAX_NAME = 100;

const BOOST: Record<string, number> = { title: 4, description: 2, text: 1 };

// Começa por letra ou número; os acentos soltos (\p{M}) seguem na palavra. Assim
// o seletor de "⚠️Atenção" não entra nela.
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu;
// Fronteiras de camelCase: "readFile", "XMLParser" e "XMLId". O plural de uma
// sigla ("URLs") não se parte.
const CAMEL =
  /(?<=[\p{Ll}\p{N}]\p{M}*)(?=\p{Lu})|(?<=\p{Lu}\p{M}*)(?=\p{Lu}\p{M}*\p{Ll})(?!\p{Lu}\p{M}*s(?![\p{Ll}\p{M}]))/u;
// As mesmas e mais uma: com uma maiúscula depois do "s" não dá para saber se é
// um plural ("URLs|List") ou uma palavra ("XML|Is|Valid").
const CAMEL_ALL =
  /(?<=[\p{Ll}\p{N}]\p{M}*)(?=\p{Lu})|(?<=\p{Lu}\p{M}*)(?=\p{Lu}\p{M}*\p{Ll})(?!\p{Lu}\p{M}*s(?![\p{Lu}\p{Ll}\p{M}]))/u;

// Minúsculas, sem acento e sem formas de compatibilidade ("ﬁ", "º", "ß").
const fold = (word: string) =>
  // O atalho para a maioria das palavras: a busca as dobra a cada tecla.
  /^[a-z0-9]*$/.test(word)
    ? word
    : word
        .normalize("NFKD")
        .toLowerCase()
        .replace(/\p{M}/gu, "")
        .replaceAll("ß", "ss")
        .replaceAll("ς", "σ");

const splitWords = (text: string): string[] => text.match(WORD) ?? [];

interface Start {
  at: number;
  // As partes que começam aqui, a maior antes, e o final do nome.
  parts: string[];
  ending: string;
}

// As partes de um camelCase, nas duas leituras, pelo lugar onde começam. Um
// final é da parte até o fim do nome, para "userNam" achar "getUserName".
function camelStarts(word: string): Start[] {
  // Quase toda palavra: sem maiúscula no meio, não há o que partir.
  const rest = word.slice(1);
  if (rest === rest.toLowerCase()) return [];
  const all = word.split(CAMEL_ALL);
  if (all.length === 1) return [];
  const wide = new Map<number, string>();
  let at = 0;
  for (const part of word.split(CAMEL)) {
    wide.set(at, part);
    at += part.length;
  }
  at = 0;
  return all.map((part) => {
    const start: Start = {
      at,
      parts: [...new Set([wide.get(at) ?? part, part])],
      ending: at > 0 && word.length <= MAX_NAME ? word.slice(at) : "",
    };
    at += part.length;
    return start;
  });
}

// No índice, camelCase entra inteiro, em partes e em cada final.
function indexTokens(text: string): string[] {
  return splitWords(text).flatMap((word) => [
    word,
    ...camelStarts(word).flatMap(({ parts, ending }) =>
      // O último final é a própria parte.
      ending && !parts.includes(ending) ? [...parts, ending] : parts,
    ),
  ]);
}

interface Occurrence {
  start: number;
  end: number;
  // As palavras da consulta, pela posição, que este pedaço mostra.
  keys: number[];
}

// Onde os termos achados aparecem no texto original: a palavra inteira ou, se
// não, o final do camelCase ou a parte que foi achada. `found` traz os termos de
// cada palavra da consulta.
function occurrences(text: string, found: Set<string>[]): Occurrence[] {
  const result: Occurrence[] = [];
  // `inner` são as partes que o pedaço cobre: os termos delas também contam.
  const add = (piece: string, start: number, inner: string[] = []) => {
    const term = fold(piece);
    if (!found.some((terms) => terms.has(term))) return false;
    const shown = [term, ...inner.map(fold)];
    const keys = [...found.keys()].filter((i) =>
      shown.some((t) => found[i].has(t)),
    );
    result.push({ start, end: start + piece.length, keys });
    return true;
  };
  for (const match of text.matchAll(WORD)) {
    if (add(match[0], match.index)) continue;
    const starts = camelStarts(match[0]);
    let shownTo = 0;
    for (const [i, { at, parts, ending }] of starts.entries()) {
      // Já marcado, dentro de uma parte maior.
      if (at < shownTo) continue;
      const start = match.index + at;
      const inner = () => starts.slice(i).flatMap((next) => next.parts);
      if (ending && add(ending, start, inner())) break;
      const part = parts.find((piece) => add(piece, start));
      if (part) shownTo = at + part.length;
    }
  }
  return result;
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
    const keys = new Set<number>();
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

function toHit(doc: SearchDoc, found: Set<string>[]): SearchHit {
  // O trecho sai do texto; sem o termo nele, da descrição.
  let source = doc.text;
  let shown = occurrences(source, found);
  if (!shown.length) {
    const inDescription = occurrences(doc.description, found);
    if (inDescription.length || doc.description) {
      source = doc.description;
      shown = inDescription;
    }
  }
  return {
    url: doc.url,
    title: segments(doc.title, occurrences(doc.title, found)),
    excerpt: segments(source, shown, ...excerptRange(source, shown)),
  };
}

// O quanto um termo do índice serve a uma palavra da consulta: os erros até o
// começo dele, e se esses erros o deixam inteiro.
interface Near {
  distance: number;
  whole: boolean;
}
type Nearness = (term: string) => Near | undefined;

const startsWith =
  (word: string): Nearness =>
  (term) =>
    term.startsWith(word) ? { distance: 0, whole: term === word } : undefined;

// Em um texto achado, os termos mais próximos de cada palavra da consulta, a
// soma dos erros e a dos pesos: o campo de maior peso em que o termo aparece,
// valendo o dobro se aparece inteiro.
function judge(result: SearchResult, near: Nearness[]) {
  const matched = Object.entries(result.match);
  let distance = 0;
  let rank = 0;
  const found = near.map((nearness) => {
    let closest = Infinity;
    let best = 0;
    let terms = new Set<string>();
    for (const [term, fields] of matched) {
      const match = nearness(term);
      if (!match || match.distance > closest) continue;
      if (match.distance < closest) {
        closest = match.distance;
        best = 0;
        terms = new Set();
      }
      terms.add(term);
      for (const field of fields) {
        best = Math.max(best, BOOST[field] * (match.whole ? 2 : 1));
      }
    }
    distance += closest;
    rank += best;
    return terms;
  });
  return { result, distance, rank, found };
}

// Quantos erros se tolera numa palavra.
function tolerance(word: string) {
  if (word.length < 3 || word.length > MAX_FUZZY_LENGTH) return 0;
  return word.length < 6 ? 1 : 2;
}

// Os termos com um começo a até `limit` erros da palavra; trocar duas letras
// vizinhas vale 1 (Damerau). Os termos vêm em ordem, e um aproveita as linhas da
// tabela que o anterior já fez para o começo que têm em comum.
function nearTerms(word: string, terms: string[], limit: number) {
  const near = new Map<string, Near>();
  const size = word.length;
  const deepest = size + limit;
  // rows[j][i]: erros entre as i primeiras letras da palavra e as j do termo.
  const rows = Array.from({ length: deepest + 1 }, (_, j) =>
    Uint8Array.from({ length: size + 1 }, (_, i) => (j ? 0 : i)),
  );
  // Por linha, a menor distância até ela e se dali ainda se chega a `limit`.
  const best = [size];
  const open = [true];
  let last = "";
  let depth = 0;
  for (const term of terms) {
    // Com 3 letras, a primeira precisa estar certa.
    if (size === 3 && term[0] !== word[0]) continue;
    let j = 0;
    while (j < depth && term[j] === last[j]) j++;
    const end = Math.min(term.length, deepest);
    // A troca de vizinhas parte de duas linhas atrás.
    while (j < end && (open[j] || (j > 0 && open[j - 1]))) {
      const row = rows[j + 1];
      const above = rows[j];
      let least = (row[0] = j + 1);
      for (let i = 1; i <= size; i++) {
        let cost = Math.min(
          above[i] + 1,
          row[i - 1] + 1,
          above[i - 1] + (word[i - 1] === term[j] ? 0 : 1),
        );
        if (
          i > 1 &&
          j > 0 &&
          word[i - 1] === term[j - 1] &&
          word[i - 2] === term[j]
        ) {
          cost = Math.min(cost, rows[j - 1][i - 2] + 1);
        }
        row[i] = cost;
        if (cost < least) least = cost;
      }
      j++;
      best[j] = Math.min(best[j - 1], row[size]);
      open[j] = least <= limit;
    }
    last = term;
    depth = j;
    const distance = best[j];
    if (distance <= limit) {
      const whole = j === term.length && rows[j][size] === distance;
      near.set(term, { distance, whole });
    }
  }
  return near;
}

export function createEngine(docs: SearchDoc[]): SearchEngine {
  const vocabulary = new Set<string>();
  const index = new MiniSearch<SearchDoc & { id: number }>({
    fields: ["title", "description", "text"],
    tokenize: indexTokens,
    processTerm: (token) => {
      const term = fold(token);
      if (term) vocabulary.add(term);
      return term || null;
    },
    // Na consulta o camelCase não se parte: "readF" é o começo de "readFile".
    // As palavras já chegam separadas e dobradas: "½" vira "1⁄2", que não
    // pode ser partido de novo.
    searchOptions: {
      tokenize: (word) => [word],
      processTerm: (word) => word,
      prefix: true,
      boost: BOOST,
    },
  });
  index.addAll(docs.map((doc, id) => ({ ...doc, id })));
  const terms = [...vocabulary].sort();

  const exact = (words: string[]) => {
    const near = words.map(startsWith);
    return index
      .search({ combineWith: "AND", queries: words })
      .map((result) => judge(result, near));
  };

  const similar = (words: string[]) => {
    if (words.length > MAX_FUZZY_WORDS) return [];
    const near: Nearness[] = [];
    const queries = [];
    for (const word of words) {
      const limit = tolerance(word);
      if (!limit) {
        near.push(startsWith(word));
        queries.push(word);
        continue;
      }
      const close = nearTerms(word, terms, limit);
      if (!close.size) return [];
      near.push((term) => close.get(term));
      queries.push({
        combineWith: "OR" as const,
        prefix: false,
        queries: [...close.keys()],
      });
    }
    return index
      .search({ combineWith: "AND", queries })
      .map((result) => judge(result, near));
  };

  return {
    search(query) {
      const words = [...new Set(splitWords(query).map(fold))].filter(Boolean);
      if (!words.length) return { hits: [], total: 0, approximate: false };

      let results = exact(words);
      const approximate = !results.length;
      if (approximate) results = similar(words);
      // Os mais próximos, o peso e, no empate, a pontuação.
      results.sort(
        (a, b) =>
          a.distance - b.distance ||
          b.rank - a.rank ||
          b.result.score - a.result.score,
      );

      return {
        hits: results
          .slice(0, MAX_HITS)
          .map(({ result, found }) => toHit(docs[result.id], found)),
        total: results.length,
        approximate: approximate && results.length > 0,
      };
    },
  };
}
