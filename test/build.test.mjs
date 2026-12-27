import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSite, renderMarkdown, wordCount } from "../src/build.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOCS = join(__dirname, "..", "docs");

test("renderMarkdown produces headings, TOC, blockquotes, and footnote links", () => {
  const { html, toc } = renderMarkdown("## Thesis\n\nHello **world**[^1].\n\n> Quoted line.");
  assert.equal(toc.length, 1);
  assert.equal(toc[0].id, "thesis");
  assert.match(html, /<h2 id="thesis">Thesis<\/h2>/);
  assert.match(html, /<strong>world<\/strong>/);
  assert.match(html, /href="#fn-1"/);
  assert.match(html, /<blockquote>/);
});

test("buildSite generates homepage, essay pages, RSS, Atom, and JSON Feed", () => {
  const res = buildSite();
  assert.ok(res.count >= 1, "expected at least 1 published essay");

  const indexHtml = readFileSync(join(DOCS, "index.html"), "utf8");
  assert.match(indexHtml, /The Marginal Stack/);
  assert.match(indexHtml, /rss\.xml/);

  for (const e of res.essays) {
    assert.ok(e.words >= 1200, `essay ${e.slug} should be long-form (>=1200 words), got ${e.words}`);
    const pagePath = join(DOCS, "essays", e.slug, "index.html");
    assert.ok(existsSync(pagePath), `missing essay page: ${pagePath}`);
    const pageHtml = readFileSync(pagePath, "utf8");
    assert.match(pageHtml, /application\/ld\+json/);
    assert.match(pageHtml, /Footnotes/);
  }

  const rss = readFileSync(join(DOCS, "rss.xml"), "utf8");
  assert.match(rss, /<rss version="2\.0"/);
  assert.match(rss, /<content:encoded>/);

  const atom = readFileSync(join(DOCS, "atom.xml"), "utf8");
  assert.match(atom, /<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom">/);

  const feed = JSON.parse(readFileSync(join(DOCS, "feed.json"), "utf8"));
  assert.equal(feed.version, "https://jsonfeed.org/version/1.1");
  assert.equal(feed.items.length, res.count);
});

test("wordCount ignores HTML tags", () => {
  assert.equal(wordCount("<p>One <strong>two</strong> three</p>"), 3);
});
