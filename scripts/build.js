/* Ahoskie Energy build step (runs on Netlify, no dependencies).
   1. Writes the news list into index.html and news.html as plain HTML,
      so crawlers that do not run JavaScript can read it.
   2. Writes FAQPage structured data into faq.html from its questions.
   3. Writes sitemap.xml, including the press PDFs.
   Each part replaces only the text between its marker comments, so it
   is safe to run more than once. */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SITE = "https://ahoskieenergy.com";
const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const write = (f, s) => fs.writeFileSync(path.join(ROOT, f), s);
const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");
const strip = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const unescapeHtml = (s) => s.replace(/&nbsp;/g, " ").replace(/&#39;|&rsquo;/g, "'")
  .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&amp;/g, "&");

function between(html, name, inner) {
  const re = new RegExp("(<!-- " + name + ":start -->)[\\s\\S]*?(<!-- " + name + ":end -->)");
  if (!re.test(html)) throw new Error("Marker " + name + " not found");
  return html.replace(re, "$1" + inner + "$2");
}

function formatDate(iso) {
  const p = String(iso).split("-");
  if (p.length !== 3) return iso;
  return MONTHS[parseInt(p[1], 10) - 1] + " " + parseInt(p[2], 10) + ", " + p[0];
}

// ---- News ----
let items = [];
try {
  const text = read("news/news.json");
  if (text.trim()) items = JSON.parse(text).items || [];
} catch (e) {
  console.warn("news.json could not be read, news list left empty:", e.message);
}
items = items.filter((i) => i.published !== false)
  .sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : -1));

function row(item) {
  // An item saved without a PDF or web address still renders, just
  // without a link, the same as js/news.js does.
  const href = item.link_type === "external" && item.external_url ? item.external_url : (item.url || "");
  const action = item.link_type === "external" ? "See the story" : "Download PDF";
  const title = esc(item.title || "Untitled");
  const link = (inner) => '<a href="' + esc(encodeURI(href)) + '" target="_blank" rel="noopener">' + inner + "</a>";
  return '\n<div class="news-row"><div class="news-date"><span>' + esc(formatDate(item.date)) + "</span>" +
    (item.category ? '<span class="news-tag">' + esc(item.category) + "</span>" : "") +
    "</div><div><h3>" + (href ? link(title) : title) + "</h3>" +
    (item.summary ? "<p>" + esc(item.summary) + "</p>" : "") +
    (href ? '<div class="news-links">' + link(action) + "</div>" : "") + "</div></div>";
}
const empty = '\n<p class="news-empty">No announcements have been posted yet. Check back soon.</p>';
const listHtml = (list) => (list.length ? list.map(row).join("") : empty) + "\n";

write("index.html", between(read("index.html"), "news-latest", listHtml(items.slice(0, 3))));
write("news.html", between(read("news.html"), "news-all", listHtml(items)));

// ---- FAQ structured data ----
let faq = read("faq.html");
const qa = [];
const itemRe = /<div class="faq-item">([\s\S]*?)<\/div>/g;
let m;
while ((m = itemRe.exec(faq))) {
  const q = /<h3>([\s\S]*?)<\/h3>/.exec(m[1]);
  if (!q) continue;
  const answer = m[1].slice(q.index + q[0].length);
  qa.push({
    "@type": "Question",
    name: unescapeHtml(strip(q[1])),
    acceptedAnswer: { "@type": "Answer", text: unescapeHtml(strip(answer)) },
  });
}
const faqLd = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: qa };
faq = between(faq, "faq-schema", '\n<script type="application/ld+json">' +
  JSON.stringify(faqLd).replace(/</g, "\\u003c") + "</script>\n");
write("faq.html", faq);

// ---- Sitemap ----
const today = new Date().toISOString().slice(0, 10);
const urls = ["/", "/faq.html", "/news.html", "/contact.html", "/privacy.html",
  "/downloads/ahoskie-energy-faq.pdf"];
items.forEach((i) => {
  if (i.link_type !== "external" && i.url) urls.push("/" + encodeURI(i.url.replace(/^\//, "")));
});
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  [...new Set(urls)].map((u) => "  <url><loc>" + esc(SITE + u) + "</loc><lastmod>" +
    today + "</lastmod></url>").join("\n") + "\n</urlset>\n";
write("sitemap.xml", sitemap);

console.log("Build done: " + items.length + " news items, " + qa.length +
  " FAQ questions, " + urls.length + " sitemap URLs.");
