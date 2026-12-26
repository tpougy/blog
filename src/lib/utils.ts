import { defaultLang, type languages, ui } from "@i18n/ui";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Anos e posts do mais novo ao mais antigo.
export function postsByYear<T extends { data: { date: Date } }>(posts: T[]) {
  const sorted = [...posts].sort(
    (a, b) => b.data.date.valueOf() - a.data.date.valueOf(),
  );
  const years: { year: number; posts: T[] }[] = [];
  for (const post of sorted) {
    const year = post.data.date.getFullYear();
    const last = years.at(-1);
    if (last?.year === year) {
      last.posts.push(post);
    } else {
      years.push({ year, posts: [post] });
    }
  }
  return years;
}

// Um arquivo sem corpo chega sem `body` na coleção.
export function readingTime(
  html: string | undefined = "",
  lang: keyof typeof languages,
) {
  const msg =
    lang == defaultLang
      ? ui.pt["content.reading_time"]
      : ui.en["content.reading_time"];

  // O código de um post interativo não é lido. Só os blocos que começam a linha:
  // uma menção a <script> no meio de uma frase não apaga o texto.
  const textOnly = html
    .replace(/^<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gm, "")
    .replace(/<[^>]+>/g, "");

  const wordCount = textOnly.split(/\s+/).length;

  const readingTimeMinutes = (wordCount / 200 + 1).toFixed();

  return `${readingTimeMinutes} ${msg}`;
}

export function dateRange(startDate: Date, endDate?: Date | string): string {
  const startMonth = startDate.toLocaleString("default", { month: "short" });
  const startYear = startDate.getFullYear().toString();
  let endMonth;
  let endYear;

  if (endDate) {
    if (typeof endDate === "string") {
      endMonth = "";
      endYear = endDate;
    } else {
      endMonth = endDate.toLocaleString("default", { month: "short" });
      endYear = endDate.getFullYear().toString();
    }
  }

  return `${startMonth}${startYear} - ${endMonth}${endYear}`;
}
