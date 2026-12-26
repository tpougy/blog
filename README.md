# tpougy blog

_Based on [Astro Nano](https://github.com/markhorn-dev/astro-nano)_

My personal blog to share dive deep into programming and tech topics.

## Internationalization (i18n)

Implemented i18n features to support English (en) and Portuguese (pt-BR) dinamically as selected by the user.

## Comment Engine

Using [Cusdis](https://cusdis.com/) as the engine for the comment section on blog posts.

## 💻 Commands to Run the Dev

All commands are run from the root of the project. The project uses [Bun](https://bun.sh) and the Node version in `.nvmrc` (22.24.0):

```bash
nvm install   # first time only
nvm use
bun install
```

| Command                          | Action                                                   |
| :------------------------------- | :------------------------------------------------------- |
| `bun run dev`                    | Starts local dev server at `localhost:4321`              |
| `bun run dev:network`            | Starts local dev server on local network                 |
| `bun run dev:search`             | Full build + Pagefind + dev server (for search testing)  |
| `bun run build`                  | Fetches the content and builds the site to `./dist/`     |
| `bun run preview`                | Preview your build locally, before deploying             |
| `bun run preview:network`        | Preview build on local network                           |
| `bun run astro ...`              | Run CLI commands like `astro add`, `astro check`         |
| `bun run lint`                   | Run ESLint                                               |
| `bun run lint:fix`               | Auto-fix ESLint issues                                   |
| `bun run test:unit`              | Unit tests                                               |
| `bun run test:content <mode>`    | Browser tests on the fixtures: `clone`, `link`, `minimo` |
| `bun run test:e2e`               | Smoke tests on the built `dist/`                         |
| `bash tests/e2e/build-errors.sh` | Checks that broken content fails the build               |

The browser tests need `bunx playwright install chromium` once.

# Aider Chat to Help

`uv pip install --upgrade aider-chat`

## Local Development

Posts (`.svx`, [mdsvex](https://mdsvex.com)) and projects (Markdown) live in [blog-content](https://github.com/tpougy/blog-content), whose README is the writing guide. The `content/` directory is a build-time artifact: it is listed in `.gitignore`, never committed here, and must exist before running the dev server.

### Option 1: Run build.sh

```bash
bun run build
bun run dev
```

The build **deletes `content/`**, clones `blog-content` and builds the site. It needs internet access. `CONTENT_REF=<branch>` clones another branch; `CONTENT_SOURCE=<folder>` copies a local folder instead.

### Option 2: Symlink (for local editing)

If you have a local clone of `blog-content` in the parent directory:

```bash
rm -rf content && ln -s ../blog-content content
```

Changes to posts and components show up without restarting. Restart the dev server after changing the content's `mdsvex/` folder or adding a Svelte library. If `blog-content` has a `package.json`, run `bun install` there first.
