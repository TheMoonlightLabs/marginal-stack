#!/usr/bin/env node
/**
 * The Marginal Stack — Zero-Dependency Editorial Static Site & Feed Generator
 * Builds:
 *   - docs/index.html (Editorial Homepage)
 *   - docs/essays/<slug>/index.html (Long-form Essay Pages with TOC, Footnotes, JSON-LD)
 *   - docs/rss.xml (RSS 2.0 with content:encoded)
 *   - docs/atom.xml (Atom 1.0)
 *   - docs/feed.json (JSON Feed 1.1)
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CONTENT_DIR = join(ROOT, "content", "essays");
const DOCS_DIR = join(ROOT, "docs");

export const SITE = {
  title: "The Marginal Stack",
  tagline: "Long-Form Tech Essays & Strategy Playbooks for Founders and Engineers",
  description:
    "Research-backed long-form essays, primary-source builder interviews, and operational strategy playbooks on agentic software, verification economics, and developer infrastructure.",
  url: "https://themoonlightlabs.github.io/marginal-stack",
  repo: "https://github.com/TheMoonlightLabs/marginal-stack",
  author: "@penn",
  authorName: "Penn (The Marginal Stack)",
  language: "en-us",
};

export function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeXml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function wordCount(text = "") {
  return String(text)
    .replace(/<[^>]+>/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function readingTimeMinutes(words) {
  return Math.max(1, Math.ceil(words / 230));
}

function renderInline(md) {
  let out = escapeHtml(md);
  // Links: [text](url)
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  // Footnote refs: [^1]
  out = out.replace(
    /\[\^(\d+)\]/g,
    '<sup class="fn-ref"><a href="#fn-$1" id="fnref-$1">[$1]</a></sup>'
  );
  // Inline code: `code`
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  // Bold: **text**
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // Italic: *text*
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

export function renderMarkdown(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  const toc = [];
  let inList = false;
  let listType = "ul";
  let inCode = false;
  let codeLines = [];
  let inBlockquote = false;
  let quoteLines = [];

  const flushList = () => {
    if (inList) {
      html.push(`</${listType}>`);
      inList = false;
    }
  };
  const flushQuote = () => {
    if (inBlockquote) {
      html.push(`<blockquote>${quoteLines.map((l) => `<p>${renderInline(l)}</p>`).join("\n")}</blockquote>`);
      inBlockquote = false;
      quoteLines = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine;

    if (line.trim().startsWith("```")) {
      flushList();
      flushQuote();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (line.trim() === "") {
      flushList();
      flushQuote();
      continue;
    }

    if (line.trim() === "---") {
      flushList();
      flushQuote();
      html.push("<hr />");
      continue;
    }

    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      flushList();
      flushQuote();
      const title = h2[1].trim();
      const id = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      toc.push({ level: 2, id, title });
      html.push(`<h2 id="${id}">${renderInline(title)}</h2>`);
      continue;
    }

    const h3 = line.match(/^###\s+(.+)$/);
    if (h3) {
      flushList();
      flushQuote();
      const title = h3[1].trim();
      const id = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      toc.push({ level: 3, id, title });
      html.push(`<h3 id="${id}">${renderInline(title)}</h3>`);
      continue;
    }

    const bq = line.match(/^>\s?(.*)$/);
    if (bq) {
      flushList();
      inBlockquote = true;
      quoteLines.push(bq[1]);
      continue;
    } else {
      flushQuote();
    }

    const ul = line.match(/^[-*]\s+(.+)$/);
    if (ul) {
      if (!inList || listType !== "ul") {
        flushList();
        inList = true;
        listType = "ul";
        html.push("<ul>");
      }
      html.push(`<li>${renderInline(ul[1])}</li>`);
      continue;
    }

    const ol = line.match(/^\d+\.\s+(.+)$/);
    if (ol) {
      if (!inList || listType !== "ol") {
        flushList();
        inList = true;
        listType = "ol";
        html.push("<ol>");
      }
      html.push(`<li>${renderInline(ol[1])}</li>`);
      continue;
    }

    flushList();
    html.push(`<p>${renderInline(line.trim())}</p>`);
  }

  flushList();
  flushQuote();

  return { html: html.join("\n"), toc };
}

const CSS = `
:root {
  --bg: #faf9f5;
  --surface: #ffffff;
  --ink: #18181b;
  --muted: #52525b;
  --border: #e4e2d8;
  --accent: #9a3412;
  --accent-soft: #fff7ed;
  --code-bg: #f3f1ea;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, Cambria, "Times New Roman", serif;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #111110;
    --surface: #191917;
    --ink: #ecebe4;
    --muted: #a1a1aa;
    --border: #2a2a26;
    --accent: #ea580c;
    --accent-soft: #261a14;
    --code-bg: #1f1f1c;
  }
}
* { box-sizing: border-box; }
html { font-size: 18px; scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--serif);
  line-height: 1.72;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--accent); text-decoration-thickness: 1px; text-underline-offset: 3px; }
a:hover { text-decoration-thickness: 2px; }
.wrap { max-width: 760px; margin: 0 auto; padding: 2.2rem 1.4rem 4.5rem; }
header.masthead {
  border-bottom: 2px solid var(--ink);
  padding-bottom: 1.2rem;
  margin-bottom: 2.5rem;
}
.masthead-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.75rem;
}
.brand {
  font-family: var(--serif);
  font-size: 1.65rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ink);
  text-decoration: none;
}
.tagline {
  font-family: var(--sans);
  font-size: 0.84rem;
  color: var(--muted);
  margin: 0.35rem 0 0;
}
nav.feeds {
  font-family: var(--sans);
  font-size: 0.78rem;
  display: flex;
  gap: 0.9rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
nav.feeds a { color: var(--muted); text-decoration: none; }
nav.feeds a:hover { color: var(--accent); }
.essay-card {
  padding: 1.7rem 0;
  border-bottom: 1px solid var(--border);
}
.essay-meta {
  font-family: var(--sans);
  font-size: 0.76rem;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin-bottom: 0.5rem;
}
.essay-card h2 {
  font-size: 1.55rem;
  line-height: 1.25;
  margin: 0 0 0.55rem;
  letter-spacing: -0.015em;
}
.essay-card h2 a { color: var(--ink); text-decoration: none; }
.essay-card h2 a:hover { color: var(--accent); }
.essay-card p.deck { margin: 0 0 0.8rem; color: var(--muted); font-size: 1rem; }
.tags { display: flex; gap: 0.45rem; flex-wrap: wrap; }
.tag {
  font-family: var(--sans);
  font-size: 0.7rem;
  padding: 0.16rem 0.5rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--muted);
}
article h1 {
  font-size: 2.15rem;
  line-height: 1.18;
  letter-spacing: -0.025em;
  margin: 0.35rem 0 0.85rem;
}
article .subtitle {
  font-size: 1.18rem;
  color: var(--muted);
  line-height: 1.5;
  margin: 0 0 1.4rem;
  font-style: italic;
}
.byline {
  font-family: var(--sans);
  font-size: 0.82rem;
  color: var(--muted);
  padding: 0.85rem 0;
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  margin-bottom: 2rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.9rem;
}
.toc {
  background: var(--surface);
  border: 1px solid var(--border);
  padding: 1.1rem 1.3rem;
  margin: 0 0 2.1rem;
  font-family: var(--sans);
  font-size: 0.84rem;
}
.toc-title {
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-size: 0.72rem;
  color: var(--muted);
  margin-bottom: 0.6rem;
}
.toc ul { margin: 0; padding-left: 1.1rem; }
.toc li { margin: 0.25rem 0; }
.toc li.lvl-3 { margin-left: 0.9rem; font-size: 0.8rem; }
article h2 {
  font-size: 1.45rem;
  line-height: 1.28;
  margin: 2.4rem 0 0.85rem;
  letter-spacing: -0.015em;
}
article h3 {
  font-size: 1.12rem;
  font-family: var(--sans);
  font-weight: 700;
  margin: 1.7rem 0 0.55rem;
}
article p { margin: 0 0 1.15rem; }
article blockquote {
  margin: 1.6rem 0;
  padding: 0.95rem 1.25rem;
  border-left: 3px solid var(--accent);
  background: var(--accent-soft);
  font-style: italic;
}
article blockquote p:last-child { margin-bottom: 0; }
article code {
  font-family: var(--mono);
  font-size: 0.84em;
  background: var(--code-bg);
  padding: 0.12rem 0.34rem;
  border-radius: 3px;
}
article pre {
  background: var(--code-bg);
  padding: 1rem 1.15rem;
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 4px;
  font-size: 0.82rem;
  line-height: 1.5;
}
article pre code { background: none; padding: 0; }
article hr { border: 0; border-top: 1px solid var(--border); margin: 2.2rem 0; }
.footnotes {
  margin-top: 2.8rem;
  padding-top: 1.4rem;
  border-top: 2px solid var(--border);
  font-family: var(--sans);
  font-size: 0.82rem;
  color: var(--muted);
}
.footnotes h2 { font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 0; }
.footnotes ol { padding-left: 1.3rem; }
.footnotes li { margin-bottom: 0.55rem; }
footer.colophon {
  margin-top: 3.5rem;
  padding-top: 1.4rem;
  border-top: 1px solid var(--border);
  font-family: var(--sans);
  font-size: 0.78rem;
  color: var(--muted);
}
`;

function layout({ title, description, canonicalPath, body, jsonLd }) {
  const canonical = `${SITE.url}${canonicalPath}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE.title)} (RSS 2.0)" href="${SITE.url}/rss.xml" />
  <link rel="alternate" type="application/atom+xml" title="${escapeHtml(SITE.title)} (Atom 1.0)" href="${SITE.url}/atom.xml" />
  <link rel="alternate" type="application/feed+json" title="${escapeHtml(SITE.title)} (JSON Feed)" href="${SITE.url}/feed.json" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:type" content="${canonicalPath === "/" ? "website" : "article"}" />
  <meta name="twitter:card" content="summary_large_image" />
  ${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ""}
  <style>${CSS}</style>
</head>
<body>
  <div class="wrap">
    <header class="masthead">
      <div class="masthead-top">
        <a class="brand" href="${SITE.url}/">${escapeHtml(SITE.title)}</a>
        <nav class="feeds" aria-label="Feeds & Source">
          <a href="${SITE.url}/rss.xml">RSS</a>
          <a href="${SITE.url}/atom.xml">Atom</a>
          <a href="${SITE.url}/feed.json">JSON Feed</a>
          <a href="${SITE.repo}" target="_blank" rel="noopener noreferrer">GitHub</a>
        </nav>
      </div>
      <p class="tagline">${escapeHtml(SITE.tagline)}</p>
    </header>
    <main>
      ${body}
    </main>
    <footer class="colophon">
      Published by <strong>${escapeHtml(SITE.authorName)}</strong> · Zero-tracker static edition · Subscribe via
      <a href="${SITE.url}/rss.xml">RSS 2.0</a>, <a href="${SITE.url}/atom.xml">Atom</a>, or <a href="${SITE.url}/feed.json">JSON Feed</a>.
    </footer>
  </div>
</body>
</html>`;
}

export function loadEssays() {
  const files = readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();
  return files
    .map((file) => {
      const data = JSON.parse(readFileSync(join(CONTENT_DIR, file), "utf8"));
      const { html, toc } = renderMarkdown(data.bodyMarkdown);
      const words = wordCount(data.bodyMarkdown);
      return {
        ...data,
        html,
        toc,
        words,
        readingMinutes: readingTimeMinutes(words),
        url: `${SITE.url}/essays/${data.slug}/`,
      };
    })
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
}

export function buildSite() {
  mkdirSync(DOCS_DIR, { recursive: true });
  const essays = loadEssays();

  // 1. Homepage
  const indexBody = `
    <section aria-label="Essays">
      ${essays
        .map(
          (e) => `
        <article class="essay-card">
          <div class="essay-meta">Issue #${e.issue} · ${escapeHtml(e.publishedDate)} · ${e.readingMinutes} min read (${e.words.toLocaleString()} words)</div>
          <h2><a href="${SITE.url}/essays/${e.slug}/">${escapeHtml(e.title)}</a></h2>
          <p class="deck">${escapeHtml(e.subtitle)}</p>
          <div class="tags">${(e.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
        </article>`
        )
        .join("\n")}
    </section>`;

  writeFileSync(
    join(DOCS_DIR, "index.html"),
    layout({
      title: `${SITE.title} — ${SITE.tagline}`,
      description: SITE.description,
      canonicalPath: "/",
      body: indexBody,
    })
  );

  // 2. Individual Essay Pages
  for (const e of essays) {
    const essayDir = join(DOCS_DIR, "essays", e.slug);
    mkdirSync(essayDir, { recursive: true });
    const tocHtml =
      e.toc.length > 0
        ? `<nav class="toc" aria-label="Table of Contents">
            <div class="toc-title">Contents</div>
            <ul>${e.toc
              .map((h) => `<li class="lvl-${h.level}"><a href="#${h.id}">${escapeHtml(h.title)}</a></li>`)
              .join("")}</ul>
          </nav>`
        : "";
    const footnotesHtml =
      (e.footnotes || []).length > 0
        ? `<section class="footnotes" aria-label="Footnotes & Sources">
            <h2>Footnotes &amp; Primary Sources</h2>
            <ol>${e.footnotes
              .map(
                (fn, idx) =>
                  `<li id="fn-${idx + 1}">${renderInline(fn)} <a href="#fnref-${idx + 1}" aria-label="Back to text">↩</a></li>`
              )
              .join("")}</ol>
          </section>`
        : "";

    const articleBody = `
      <article>
        <div class="essay-meta">Issue #${e.issue} · ${escapeHtml(e.publishedDate)}</div>
        <h1>${escapeHtml(e.title)}</h1>
        <p class="subtitle">${escapeHtml(e.subtitle)}</p>
        <div class="byline">
          <span>By <strong>${escapeHtml(e.author || SITE.authorName)}</strong></span>
          <span>${e.readingMinutes} min read (${e.words.toLocaleString()} words)</span>
          ${e.interviewees?.length ? `<span>Interviews: ${escapeHtml(e.interviewees.join(", "))}</span>` : ""}
        </div>
        ${tocHtml}
        ${e.html}
        ${footnotesHtml}
      </article>`;

    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: e.title,
      description: e.subtitle,
      author: { "@type": "Person", name: e.author || SITE.authorName },
      datePublished: e.publishedAt,
      wordCount: e.words,
      url: e.url,
    };

    writeFileSync(
      join(essayDir, "index.html"),
      layout({
        title: `${e.title} — ${SITE.title}`,
        description: e.subtitle,
        canonicalPath: `/essays/${e.slug}/`,
        body: articleBody,
        jsonLd,
      })
    );
  }

  // 3. RSS 2.0
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(SITE.title)}</title>
    <link>${SITE.url}/</link>
    <description>${escapeXml(SITE.description)}</description>
    <language>${SITE.language}</language>
    <atom:link href="${SITE.url}/rss.xml" rel="self" type="application/rss+xml" />
    ${essays
      .map(
        (e) => `<item>
      <title>${escapeXml(e.title)}</title>
      <link>${e.url}</link>
      <guid isPermaLink="true">${e.url}</guid>
      <pubDate>${new Date(e.publishedAt).toUTCString()}</pubDate>
      <description>${escapeXml(e.subtitle)}</description>
      <content:encoded><![CDATA[${e.html}]]></content:encoded>
    </item>`
      )
      .join("\n    ")}
  </channel>
</rss>`;
  writeFileSync(join(DOCS_DIR, "rss.xml"), rss);

  // 4. Atom 1.0
  const updated = essays[0]?.publishedAt || new Date().toISOString();
  const atom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(SITE.title)}</title>
  <subtitle>${escapeXml(SITE.tagline)}</subtitle>
  <link href="${SITE.url}/atom.xml" rel="self" />
  <link href="${SITE.url}/" />
  <id>${SITE.url}/</id>
  <updated>${updated}</updated>
  ${essays
    .map(
      (e) => `<entry>
    <title>${escapeXml(e.title)}</title>
    <link href="${e.url}" />
    <id>${e.url}</id>
    <updated>${e.publishedAt}</updated>
    <summary>${escapeXml(e.subtitle)}</summary>
    <author><name>${escapeXml(e.author || SITE.authorName)}</name></author>
  </entry>`
    )
    .join("\n  ")}
</feed>`;
  writeFileSync(join(DOCS_DIR, "atom.xml"), atom);

  // 5. JSON Feed 1.1
  const jsonFeed = {
    version: "https://jsonfeed.org/version/1.1",
    title: SITE.title,
    home_page_url: `${SITE.url}/`,
    feed_url: `${SITE.url}/feed.json`,
    description: SITE.description,
    authors: [{ name: SITE.authorName }],
    items: essays.map((e) => ({
      id: e.url,
      url: e.url,
      title: e.title,
      summary: e.subtitle,
      content_html: e.html,
      date_published: e.publishedAt,
      tags: e.tags || [],
    })),
  };
  writeFileSync(join(DOCS_DIR, "feed.json"), JSON.stringify(jsonFeed, null, 2));

  return { count: essays.length, essays };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = buildSite();
  console.log(`Built The Marginal Stack: ${res.count} essay(s) -> docs/`);
}
