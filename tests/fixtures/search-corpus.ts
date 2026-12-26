// Textos para os testes da busca: prosa com acentos e código, como nos posts.
import type { SearchDoc } from "../../src/search/engine.ts";

function docs(lang: string, items: [string, string, string][]): SearchDoc[] {
  return items.map(([title, description, text], i) => ({
    url: `/${lang}/blog/${String(i + 1).padStart(2, "0")}/`,
    title,
    description,
    text,
  }));
}

export const PT = docs("pt", [
  [
    "Começando com o Astro",
    "Configuração básica do projeto.",
    "Edite o arquivo src/consts.ts para ajustar o nome do site. A configuração é simples e não exige conhecimento prévio. export const SITE: Site = { NAME: 'Astro Nano', EMAIL: 'contato@exemplo.com.br' };",
  ],
  [
    "Lendo arquivos em Node",
    "Leitura síncrona e assíncrona.",
    "A função readFile devolve uma promessa. const conteudo = await readFile(caminho, 'utf-8'); Se o caminho não existir, há uma exceção que precisa ser tratada com atenção.",
  ],
  [
    "Introdução à programação assíncrona",
    "Promessas, async e await.",
    "Uma ação demorada não deve bloquear a execução. Em JavaScript, as promessas representam valores que ainda virão; o laço de eventos decide quando continuar.",
  ],
  [
    "Organizando o repositório",
    "Pastas, ramos e convenções.",
    "Cada repo tem sua própria história. git clone https://exemplo.com/blog.git && cd blog && bun install. Depois, crie um ramo para cada mudança e faça a revisão antes de juntar.",
  ],
  [
    "Tipagem em TypeScript",
    "Interfaces e genéricos sem mistério.",
    "interface Usuario<T> { id: number; dados: T; } A inferência de tipos evita repetição. Prefira unknown a any; o compilador avisará quando a verificação faltar.",
  ],
  [
    "Estilos com Tailwind",
    "Variáveis de cor e tema escuro.",
    "As variáveis ficam em tokens.css. html.dark { --accent: #facc15; } O botão usa a sombra dura e cantos retos, sem transições desnecessárias.",
  ],
  [
    "Publicação automática",
    "Do commit à página no ar.",
    "Quando o ramo principal recebe um commit, a construção começa sozinha. O índice de busca é gravado em dist/search/pt.json e a página é publicada em poucos minutos.",
  ],
  [
    "Análise de dados com Python",
    "Gráficos, médias e medianas.",
    "import pandas as pd df = pd.read_csv('vendas_2024.csv') A média é sensível a valores extremos; já a mediana não. Visualize a distribuição antes de tirar conclusões.",
  ],
  [
    "Expressões regulares",
    "Padrões para buscar texto.",
    "O padrão /\\p{L}+/gu encontra sequências de letras em qualquer alfabeto, inclusive ç, ã e é. Cuidado com o retrocesso catastrófico em expressões aninhadas como (a+)+.",
  ],
  [
    "Acessibilidade na prática",
    "Leitores de tela e teclado.",
    "Todo botão precisa de um nome acessível. <button aria-label='Fechar'>×</button> Teste a navegação só com o teclado; o foco deve ser sempre visível e previsível.",
  ],
  [
    "Banco de dados relacional",
    "Índices, junções e transações.",
    "SELECT nome, COUNT(*) FROM pedidos GROUP BY nome; Um índice acelera a consulta, mas encarece a escrita. getUserById e NUM_POSTS_ON_HOMEPAGE são só nomes de exemplo, assim como toString e constructor.",
  ],
  [
    "Notas sobre segurança",
    "Senhas, chaves e permissões.",
    "Nunca grave a senha em texto puro. Use uma função de derivação lenta, como Argon2. O XMLParser antigo aceitava entidades externas; atualize-o já.",
  ],
]);

// Alguns com os acentos decompostos (NFD), como saem de certos editores.
for (const i of [0, 2, 6]) {
  PT[i].title = PT[i].title.normalize("NFD");
  PT[i].description = PT[i].description.normalize("NFD");
  PT[i].text = PT[i].text.normalize("NFD");
}

export const EN = docs("en", [
  [
    "Getting started with Astro",
    "Basic project configuration.",
    "Edit src/consts.ts to change the name of the site. The setup is simple. export const SITE: Site = { NAME: 'Astro Nano', EMAIL: 'hello@example.com' };",
  ],
  [
    "Reading files in Node",
    "Synchronous and asynchronous reads.",
    "The readFile function returns a promise. const content = await readFile(path, 'utf-8'); A missing path throws an error that you must handle carefully.",
  ],
  [
    "Asynchronous programming",
    "Promises, async and await.",
    "A slow action should not block execution. In JavaScript, promises stand for values that are yet to come; the event loop decides when to resume.",
  ],
  [
    "Keeping a tidy repository",
    "Folders, branches and conventions.",
    "Every repo has its own history. git clone https://example.com/blog.git && cd blog && bun install. Create one branch per change and review it before merging.",
  ],
  [
    "Typing with TypeScript",
    "Interfaces and generics.",
    "interface User<T> { id: number; data: T; } Type inference avoids repetition. Prefer unknown over any; the compiler complains when a check is missing.",
  ],
  [
    "Styling with Tailwind",
    "Colour variables and dark theme.",
    "Variables live in tokens.css. html.dark { --accent: #facc15; } Buttons use a hard shadow and square corners, without needless transitions.",
  ],
  [
    "Continuous deployment",
    "From commit to production.",
    "When the main branch receives a commit, the build starts on its own. The search index is written to dist/search/en.json and the page goes live within minutes.",
  ],
  [
    "Data analysis in Python",
    "Charts, means and medians.",
    "import pandas as pd df = pd.read_csv('sales_2024.csv') The mean is sensitive to outliers, whereas the median is not. Plot the distribution first.",
  ],
  [
    "Regular expressions",
    "Patterns for matching text.",
    "The pattern /\\p{L}+/gu matches runs of letters in any alphabet, such as café or naïve. Beware of catastrophic backtracking in nested groups like (a+)+.",
  ],
  [
    "Accessibility in practice",
    "Screen readers and keyboards.",
    "Every button needs an accessible name. <button aria-label='Close'>×</button> Test with the keyboard only; focus must stay visible and predictable.",
  ],
  [
    "Relational databases",
    "Indexes, joins and transactions.",
    "SELECT name, COUNT(*) FROM orders GROUP BY name; An index speeds up queries but slows down writes. getUserById and NUM_POSTS_ON_HOMEPAGE are just sample names, like toString and constructor.",
  ],
  [
    "Security notes",
    "Passwords, keys and permissions.",
    "Never store a password in plain text. Use a slow derivation function such as Argon2. The old XMLParser accepted external entities; upgrade it now.",
  ],
]);
