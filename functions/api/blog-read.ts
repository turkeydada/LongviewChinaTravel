/// <reference types="@cloudflare/workers-types" />

/**
 * /api/blog-read — 博客阅读统计
 * ---------------------------------------------------------------
 * POST   公开：记录一次阅读（kind=view）或停留时长（kind=dwell）。
 *        IP / 国家 / 城市由 Cloudflare 按连接附加，前端不可伪造；
 *        带有效管理员密码的请求不记录（自己预览不算阅读量）。
 * GET    管理（X-Admin-Token）：
 *        无参数 → 每篇文章的汇总（阅读量 / 独立读者 / 平均停留 / 渠道分布）
 *        ?slug=xxx → 再加最近 50 位读者明细（时间 / IP / 地区 / 渠道 / 停留）
 *
 * 注意：本接口存储明文 IP（应用户要求，用于识别读者来源）。
 * 数据表自动创建，无需手动建库。
 */

interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
}

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function clean(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  return s.replace(/[\r\n\t\x00-\x1F\x7F]/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max);
}

/** 流量渠道：直接访问 / 搜索引擎 / 社交媒体 / 其他外链 */
function channelOf(ref: string): string {
  if (!ref) return "direct";
  try {
    const host = new URL(ref).hostname.replace(/^www\./, "");
    if (!host || host === "longviewchinatravel.com") return "direct";
    if (/^(google|bing|baidu|duckduckgo|yahoo|yandex)\./.test(host)) return `search (${host})`;
    if (/^(facebook|instagram|tiktok|twitter|x|linkedin|youtube|reddit)\./.test(host)) return `social (${host})`;
    if (/whatsapp\.com$/.test(host)) return "whatsapp";
    return `referral (${host})`;
  } catch {
    return "referral";
  }
}

async function migrate(DB: D1Database) {
  await DB.prepare(
    `CREATE TABLE IF NOT EXISTS blog_reads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER,
      slug TEXT,
      kind TEXT,
      ip TEXT,
      country TEXT,
      city TEXT,
      channel TEXT,
      dwell_ms INTEGER DEFAULT 0,
      sid TEXT
    )`
  ).run();
  await DB.prepare("CREATE INDEX IF NOT EXISTS idx_blog_reads_slug ON blog_reads(slug)").run();
  await DB.prepare("CREATE INDEX IF NOT EXISTS idx_blog_reads_ts ON blog_reads(ts)").run();
}

function isAdmin(request: Request, env: Env): boolean {
  const token = request.headers.get("X-Admin-Token") ?? "";
  return !!env.ADMIN_TOKEN && token === env.ADMIN_TOKEN;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false }, 400);
  }

  const slug = clean(data.slug, 100);
  const kind = clean(data.kind, 10);
  if (!slug || (kind !== "view" && kind !== "dwell")) return json({ ok: false }, 400);
  const dwellMs = Math.max(0, Math.min(Number(data.dwellMs) || 0, 3_600_000));

  try {
    await migrate(env.DB);

    // 只统计真实存在的文章，且作者本人（带管理密码）的预览不计入
    if (isAdmin(request, env)) return json({ ok: true, skipped: "admin" });
    const post = await env.DB.prepare("SELECT id FROM blog_posts WHERE slug = ? AND published = 1")
      .bind(slug)
      .first<{ id: number }>();
    if (!post) return json({ ok: false }, 404);

    const cf = (request as Request & { cf?: Record<string, unknown> }).cf ?? {};
    const ip = request.headers.get("CF-Connecting-IP") ?? "";
    const country = clean(cf.country ?? request.headers.get("CF-IPCountry"), 4);
    const city = clean(cf.city, 60);
    const channel = channelOf(clean(data.referrer, 300));

    await env.DB.prepare(
      "INSERT INTO blog_reads (ts, slug, kind, ip, country, city, channel, dwell_ms, sid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(Date.now(), slug, kind, clean(ip, 60), country, city, channel, dwellMs, clean(data.sid, 40))
      .run();

    // 滚动清理：阅读记录保留 180 天
    await env.DB.prepare("DELETE FROM blog_reads WHERE ts < ?")
      .bind(Date.now() - 180 * 86400_000)
      .run();

    return json({ ok: true });
  } catch {
    return json({ ok: false }, 500);
  }
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAdmin(request, env)) return json({ success: false, msg: "Unauthorized" }, 401);

  try {
    await migrate(env.DB);

    // 每篇文章汇总
    const { results: summary } = await env.DB.prepare(
      `SELECT slug,
              SUM(CASE WHEN kind = 'view' THEN 1 ELSE 0 END) AS views,
              COUNT(DISTINCT CASE WHEN kind = 'view' THEN ip END) AS readers,
              AVG(CASE WHEN kind = 'dwell' AND dwell_ms > 0 THEN dwell_ms END) AS avg_dwell
       FROM blog_reads GROUP BY slug`
    ).all<{ slug: string; views: number; readers: number; avg_dwell: number | null }>();

    // 渠道分布
    const { results: channels } = await env.DB.prepare(
      "SELECT slug, channel, COUNT(*) AS n FROM blog_reads WHERE kind = 'view' GROUP BY slug, channel ORDER BY n DESC"
    ).all<{ slug: string; channel: string; n: number }>();

    const stats: Record<string, {
      views: number; readers: number; avgDwellMs: number;
      channels: { channel: string; n: number }[];
    }> = {};
    for (const s of summary ?? []) {
      stats[s.slug] = {
        views: s.views ?? 0,
        readers: s.readers ?? 0,
        avgDwellMs: Math.round(s.avg_dwell ?? 0),
        channels: [],
      };
    }
    for (const c of channels ?? []) {
      stats[c.slug]?.channels.push({ channel: c.channel, n: c.n });
    }

    // 可选：单篇文章的读者明细
    const slug = clean(new URL(request.url).searchParams.get("slug"), 100);
    let readers: unknown[] = [];
    if (slug) {
      const { results } = await env.DB.prepare(
        `SELECT v.ts, v.ip, v.country, v.city, v.channel,
                (SELECT MAX(d.dwell_ms) FROM blog_reads d
                  WHERE d.slug = v.slug AND d.sid = v.sid AND d.kind = 'dwell') AS dwell_ms
         FROM blog_reads v
         WHERE v.slug = ? AND v.kind = 'view'
         ORDER BY v.ts DESC LIMIT 50`
      ).bind(slug).all();
      readers = results ?? [];
    }

    return json({ success: true, stats, readers });
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};
