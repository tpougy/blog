// Bloqueia tudo que é externo; só o Cusdis responde, com uma lista vazia.
/** @param {import("@playwright/test").BrowserContext} context */
export async function blockExternal(context) {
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
}
