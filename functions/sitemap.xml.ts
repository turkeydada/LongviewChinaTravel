/// <reference types="@cloudflare/workers-types" />

/**
 * /sitemap.xml — 动态站点地图
 * ---------------------------------------------------------------
 * 静态页面（含多语言 xhtml:link 备选）+ 博客分类 + 数据库里全部已发布文章。
 * 发新文章后站点地图自动更新，无需手动维护。
 * Pages Functions 优先于同名静态文件，因此本函数接管 /sitemap.xml。
 */

interface Env {
  DB: D1Database;
}

const BASE = "https://longviewchinatravel.com";
const LANGS: [string, string][] = [
  ["en", ""],
  ["zh-CN", "zh"],
  ["it", "it"],
  ["es", "es"],
  ["fr", "fr"],
  ["de", "de"],
  ["pt", "pt"],
];

function altBlock(path: string): string {
  const lines = LANGS.map(
    ([hreflang, code]) =>
      `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${BASE}${path}${code ? `?lang=${code}` : ""}"/>`
  );
  lines.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${BASE}${path}"/>`);
  return lines.join("\n");
}

function url(
  path: string,
  lastmod: string,
  freq: string,
  prio: string,
  multilingual = true
): string {
  return (
    `  <url>\n    <loc>${BASE}${path}</loc>\n` +
    (multilingual ? altBlock(path) + "\n" : "") +
    `    <lastmod>${lastmod}</lastmod>\n` +
    `    <changefreq>${freq}</changefreq>\n` +
    `    <priority>${prio}</priority>\n  </url>`
  );
}

const CATEGORIES = [
  "natural-landscapes",
  "urban-tech",
  "local-cuisine",
  "traditional-culture",
  "travel-tips",
  "business-travel",
  "unique-experiences",
];

function staticPages(today: string): string[] {
  const pages = [
    url("/", today, "weekly", "1.0"),
    url("/leisure", today, "monthly", "0.9"),
    url("/business", today, "monthly", "0.9"),
    url("/blog", today, "weekly", "0.8"),
  ];
  for (const c of CATEGORIES) {
    pages.push(url(`/blog/category/${c}`, today, "weekly", "0.7", false));
  }
  pages.push(
    url("/privacy", "2026-10-22", "yearly", "0.5", false),
    url("/terms", "2026-10-22", "yearly", "0.5", false),
    url("/cookies", "2026-10-22", "yearly", "0.5", false),
    url("/refund", "2026-10-22", "yearly", "0.5", false),
    url("/about", "2026-10-22", "monthly", "0.5", false),
    url("/faq", "2026-10-22", "monthly", "0.5", false)
  );
  return pages;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const today = new Date().toISOString().slice(0, 10);
  const pages = staticPages(today);

  // 已发布博客文章：slug 只含安全字符，lastmod 取更新时间
  try {
    const { results } = await context.env.DB.prepare(
      "SELECT slug, updated_at FROM blog_posts WHERE published = 1 ORDER BY created_at DESC LIMIT 500"
    ).all<{ slug: string; updated_at: number }>();
    for (const p of results ?? []) {
      if (!/^[a-z0-9-]+$/.test(p.slug)) continue;
      const lastmod = new Date(p.updated_at || Date.now()).toISOString().slice(0, 10);
      pages.push(url(`/blog/${p.slug}`, lastmod, "monthly", "0.6", false));
    }
  } catch {
    /* 数据库不可用时只输出静态页 */
  }

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n' +
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    pages.join("\n") +
    "\n</urlset>\n";

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
};
