import { chromium, Browser, BrowserContext, Page } from "playwright";

// ── Types ──────────────────────────────────────────────

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  engine: SearchEngine;
}

export interface FetchedPage {
  url: string;
  title: string;
  markdown: string;
}

// ── Search Engine enum ─────────────────────────────────

export enum SearchEngine {
  Mojeek = "mojeek",
  Brave = "brave",
  Ecosia = "ecosia",
  Bing = "bing",
}

// ── Engine definitions ─────────────────────────────────

interface EngineDef {
  searchUrl: (q: string) => string;
  extractFn: string; // JS code evaluated in page context
  needsNetworkIdle?: boolean; // for JS-heavy engines like Ecosia
}

const ENGINE_DEFS: Record<SearchEngine, EngineDef> = {
  [SearchEngine.Mojeek]: {
    searchUrl: (q) =>
      `https://www.mojeek.com/search?q=${encodeURIComponent(q)}`,
    extractFn: `(function(){
      var items = [];
      document.querySelectorAll('.results li').forEach(function(el){
        var a = el.querySelector('h2 a.title');
        if (!a) return;
        var url = a.getAttribute('href')||'';
        var snip = el.querySelector('p.s');
        items.push({
          title: a.textContent.trim(),
          url: url,
          snippet: snip ? snip.textContent.trim() : ''
        });
      });
      return items;
    })()`,
  },

  [SearchEngine.Brave]: {
    searchUrl: (q) =>
      `https://search.brave.com/search?q=${encodeURIComponent(q)}`,
    extractFn: `(function(){
      var items = [];
      document.querySelectorAll('.snippet').forEach(function(el){
        // Skip video, image, and non-web snippets
        if (el.querySelector('.video-snippet, .image-snippet, .news-snippet')) return;
        // Title is an <a> with class "title" or inside .result-content
        var titleLink = el.querySelector('a.title, a[class*="title"], .result-content > a[href*="//"]');
        if (!titleLink) return;
        var url = titleLink.getAttribute('href')||'';
        // Strip Brave tracking params from URL
        var title = titleLink.textContent.trim();
        // Clean Brave's multi-line title format — take the heading text
        var headingEl = el.querySelector('.heading-text, .search-snippet-title');
        if (headingEl) title = headingEl.textContent.trim();
        // Description
        var desc = el.querySelector('.generic-snippet, [class*="description"], .snippet-content');
        var snip = desc ? desc.textContent.trim() : '';
        items.push({title: title, url: url, snippet: snip});
      });
      return items;
    })()`,
  },

  [SearchEngine.Ecosia]: {
    searchUrl: (q) =>
      `https://www.ecosia.org/search?q=${encodeURIComponent(q)}`,
    needsNetworkIdle: true,
    extractFn: `(function(){
      var items = [];
      // Ecosia renders results in Vue components inside article.result elements
      document.querySelectorAll('.result').forEach(function(el){
        // After Vue render, the real link is the first meaningfule anchor
        var links = el.querySelectorAll('a[href*="//"]');
        var realLink = null;
        links.forEach(function(a){
          var h = a.getAttribute('href')||'';
          // Skip "Learn more", "Report result", and support links
          if (h.includes('support.ecosia.org')) return;
          if (h.includes('support.google.com')) return;
          if (!realLink) realLink = a;
        });
        if (!realLink) return;
        var snip = el.querySelector('.result__snippet, [data-testid="result-snippet"], p');
        items.push({
          title: realLink.textContent.trim(),
          url: realLink.getAttribute('href')||'',
          snippet: snip ? snip.textContent.trim() : ''
        });
      });
      return items;
    })()`,
  },

  [SearchEngine.Bing]: {
    searchUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
    extractFn: `(function(){
      var items = [];
      document.querySelectorAll('.b_algo').forEach(function(el){
        var a = el.querySelector('h2 a');
        if (!a) return;
        var snip = el.querySelector('.b_caption p, .b_lineclamp, .b_algoSlug');
        items.push({
          title: a.textContent.trim(),
          url: a.getAttribute('href')||'',
          snippet: snip ? snip.textContent.trim() : ''
        });
      });
      return items;
    })()`,
  },
};

// ── Noise removal for page fetches ─────────────────────

const NOISE_SELECTORS = [
  "script", "style", "nav", "footer", "header",
  "noscript", "iframe", "svg", "img", "video", "audio", "canvas",
  '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
];

// ── Helpers ────────────────────────────────────────────

function decodeBingUrl(href: string): string {
  try {
    const u = new URL(href);
    const encoded = u.searchParams.get("u");
    if (!encoded) return href;
    const b64 =
      encoded.length > 2 && /^a[0-9a-f]/.test(encoded.slice(0, 2))
        ? encoded.slice(2)
        : encoded;
    return Buffer.from(b64, "base64").toString("utf-8");
  } catch {
    return href;
  }
}

function formatSearchResults(query: string, results: SearchResult[]): string {
  if (results.length === 0) {
    return `## Search Results for "${query}"\n\n_No results found._`;
  }

  const lines: string[] = [
    `## Search Results for "${query}"`,
    "",
    `Showing ${results.length} results:`,
    "",
  ];

  results.forEach((r, i) => {
    lines.push(`${i + 1}. **[${r.title}](${r.url})**`);
    lines.push(`   ${r.url}`);
    if (r.snippet) {
      lines.push(`   > ${r.snippet}`);
    }
    lines.push("");
  });

  return lines.join("\n");
}

function dedupeResults(results: SearchResult[]): SearchResult[] {
  const seen = new Set<string>();
  return results.filter((r) => {
    const key = r.url.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── WebSearch class ────────────────────────────────────

export class WebSearch {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;

  async init(): Promise<void> {
    if (this.browser) return;
    this.browser = await chromium.launch({ headless: true });
  }

  private async newPage(): Promise<Page> {
    if (!this.browser) throw new Error("Call init() first");
    this.context = await this.browser.newContext({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      locale: "en-US",
    });
    const page = await this.context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => false });
    });
    return page;
  }

  // ── Single-engine search ─────────────────────────────

  async searchRaw(
    query: string,
    engine: SearchEngine = SearchEngine.Mojeek,
    maxResults = 10
  ): Promise<SearchResult[]> {
    const def = ENGINE_DEFS[engine];
    const page = await this.newPage();

    try {
      await page.goto(def.searchUrl(query), {
        waitUntil: def.needsNetworkIdle ? "networkidle" : "domcontentloaded",
        timeout: 20000,
      });
      // Extra wait for JS rendering
      const waitMs = def.needsNetworkIdle ? 1500 : 1500;
      await page.waitForTimeout(waitMs);

      const results: Array<{ title: string; url: string; snippet: string }> =
        await page.evaluate(def.extractFn);

      const mapped = results
        .map((r) => ({
          title: r.title,
          url: engine === SearchEngine.Bing ? decodeBingUrl(r.url) : r.url,
          snippet: r.snippet,
          engine,
        }))
        .filter((r) => r.url.startsWith("http"))
        .slice(0, maxResults);

      return mapped;
    } finally {
      await this.context?.close();
      this.context = null;
    }
  }

  async search(
    query: string,
    engine: SearchEngine = SearchEngine.Mojeek,
    maxResults = 10
  ): Promise<string> {
    const results = await this.searchRaw(query, engine, maxResults);
    return formatSearchResults(query, results);
  }

  // ── Multi-engine search (parallel) ───────────────────

  async searchMulti(
    query: string,
    engines: SearchEngine[] = [
      SearchEngine.Mojeek,
      SearchEngine.Brave,
    ],
    maxPerEngine = 7,
    maxTotal = 15
  ): Promise<string> {
    const all: SearchResult[] = [];

    const perEngine = await Promise.allSettled(
      engines.map((e) => this.searchRaw(query, e, maxPerEngine))
    );

    for (const result of perEngine) {
      if (result.status === "fulfilled") {
        all.push(...result.value);
      }
    }

    const deduped = dedupeResults(all).slice(0, maxTotal);

    const lines: string[] = [
      `## Multi-Engine Search for "${query}"`,
      "",
      `Queried ${engines.length} engines — ${deduped.length} unique results:`,
      "",
    ];

    deduped.forEach((r, i) => {
      const badge = `[${r.engine}]`;
      lines.push(`${i + 1}. **[${r.title}](${r.url})** ${badge}`);
      lines.push(`   ${r.url}`);
      if (r.snippet) lines.push(`   > ${r.snippet}`);
      lines.push("");
    });

    return lines.join("\n");
  }

  // ── Page fetching ────────────────────────────────────

  async fetchPage(url: string): Promise<FetchedPage> {
    const page = await this.newPage();

    try {
      await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 20000,
      });
      await page.waitForTimeout(2000);

      const title = await page.title();

      const markdown = await page.evaluate((selectors) => {
        const root = document.body.cloneNode(true) as HTMLElement;
        selectors.forEach((sel: string) => {
          try {
            root.querySelectorAll(sel).forEach((e) => e.remove());
          } catch {
            /* skip invalid selectors */
          }
        });

        const main = root.querySelector("main");
        const article = root.querySelector("article");
        const target =
          article && (article.textContent?.length ?? 0) > 200
            ? article
            : main && (main.textContent?.length ?? 0) > 200
              ? main
              : root;

        return (target as HTMLElement).innerText
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      }, NOISE_SELECTORS);

      return { url, title, markdown };
    } finally {
      await this.context?.close();
      this.context = null;
    }
  }

  async fetchPages(urls: string[]): Promise<string> {
    const sections: string[] = [];
    for (const url of urls) {
      try {
        const p = await this.fetchPage(url);
        sections.push(
          `### [${p.title}](${p.url})\n\n${p.markdown.slice(0, 3000)}`
        );
      } catch (e) {
        sections.push(`### ${url}\n\n_Failed to fetch: ${e}_`);
      }
    }
    return sections.join("\n\n---\n\n");
  }

  // ── Combined search + fetch ──────────────────────────

  async searchAndFetch(
    query: string,
    engine: SearchEngine = SearchEngine.Mojeek,
    fetchCount = 3
  ): Promise<string> {
    const results = await this.searchRaw(query, engine, fetchCount);
    const searchMd = formatSearchResults(query, results);
    const urls = results.map((r) => r.url);
    const pagesMd = await this.fetchPages(urls);
    return searchMd + "\n\n---\n\n## Page Contents\n\n" + pagesMd;
  }

  // ── Cleanup ──────────────────────────────────────────

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
    }
  }
}
