import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { HOME } from "@consts";
import { getLangFromSlug, getPureSlug } from "@i18n/utils";

type Context = {
  site: string;
};

export async function GET(context: Context) {
  const blog = (await getCollection("posts")).filter(
    (post) => !post.data.draft,
  );

  const projects = (await getCollection("projects")).filter(
    (project) => !project.data.draft,
  );

  const items = [...blog, ...projects].sort(
    (a, b) => new Date(b.data.date).valueOf() - new Date(a.data.date).valueOf(),
  );

  return rss({
    title: HOME.TITLE,
    description: HOME.DESCRIPTION,
    site: context.site,
    items: items.map((item) => {
      const urlSegment = item.collection === "posts" ? "blog" : item.collection;
      return {
        title: item.data.title,
        description: item.data.description,
        pubDate: item.data.date,
        link: `/${getLangFromSlug(item.id)}/${urlSegment}/${getPureSlug(item.id)}/`,
      };
    }),
  });
}
