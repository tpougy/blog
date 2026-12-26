import defaultTheme from "tailwindcss/defaultTheme";

const mono = ['"Commit Mono"', ...defaultTheme.fontFamily.mono];

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  // hover: só onde há mouse, para o preenchimento não ficar preso no toque.
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}",
    "./content/**/*.{svx,svelte}",
    "!./content/**/node_modules/**",
  ],
  theme: {
    extend: {
      // As cores mudam com o tema em src/styles/tokens.css.
      colors: {
        bg: "var(--bg)",
        box: "var(--box)",
        ink: "var(--ink)",
        strong: "var(--strong)",
        soft: "var(--soft)",
        accent: "var(--accent)",
        link: "var(--link)",
      },
      fontFamily: {
        display: ['"Cooper*"', "Georgia", "serif"],
        sans: mono,
        serif: mono,
        mono,
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
