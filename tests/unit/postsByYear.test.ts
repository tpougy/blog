import { expect, test } from "bun:test";
import { postsByYear } from "../../src/lib/utils";

const post = (date: string) => ({ data: { date: new Date(`${date}T12:00`) } });

test("agrupa por ano, com anos e posts do mais novo ao mais antigo", () => {
  const [a, b, c] = ["2024-03-01", "2025-01-05", "2024-11-15"].map(post);
  const input = [a, b, c];

  expect(postsByYear(input)).toEqual([
    { year: 2025, posts: [b] },
    { year: 2024, posts: [c, a] },
  ]);
  expect(input).toEqual([a, b, c]);
});

test("sem posts, não há anos", () => {
  expect(postsByYear([])).toEqual([]);
});
