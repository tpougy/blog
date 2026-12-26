import { expect, test as base } from "@playwright/test";
import { blockExternal } from "./block-external.mjs";

// Todo teste roda sem rede externa e falha se a página lançar algum erro.
export const test = base.extend<{ pageErrors: string[] }>({
  context: async ({ context }, use) => {
    await blockExternal(context);
    await use(context);
  },
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
