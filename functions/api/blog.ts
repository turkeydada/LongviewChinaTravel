/// <reference types="@cloudflare/workers-types" />

/**
 * /api/blog — 博客列表与发布
 * ---------------------------------------------------------------
 * GET           公开：已发布的文章列表（不含正文与图片数据，轻量）
 *               带 X-Admin-Token 时返回全部（含未发布）
 * POST          管理：发布新文章（最多 5 张图片，WebP base64）
 *
 * 数据表自动创建（CREATE IF NOT EXISTS），无需手动建库。
 * 图片存 D1 BLOB，经 /api/blog-image?id=N 提供。
 */

interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
}

type ImageInput = { data: string; alt?: string };

function json(data: unknown, status = 200, cache = "no-store") {
  return Response.json(data, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache },
  });
}

function clean(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  return s.replace(/[\r\n\t\x00-\x1F\x7F]/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max);
}

function slugify(s: string): string {
  const base = s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return base || "post";
}

async function migrate(DB: D1Database) {
  await DB.prepare(
    `CREATE TABLE IF NOT EXISTS blog_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      excerpt TEXT,
      content TEXT,
      author TEXT,
      created_at INTEGER,
      updated_at INTEGER,
      published INTEGER DEFAULT 1
    )`
  ).run();
  await DB.prepare(
    `CREATE TABLE IF NOT EXISTS blog_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      data TEXT NOT NULL,
      alt TEXT,
      sort INTEGER DEFAULT 0,
      created_at INTEGER
    )`
  ).run();
  await DB.prepare(
    "CREATE INDEX IF NOT EXISTS idx_blog_images_post ON blog_images(post_id)"
  ).run();
  await DB.prepare(
    "CREATE INDEX IF NOT EXISTS idx_blog_posts_created ON blog_posts(created_at DESC)"
  ).run();
}

function isAdmin(request: Request, env: Env): boolean {
  const token = request.headers.get("X-Admin-Token") ?? "";
  return !!env.ADMIN_TOKEN && token === env.ADMIN_TOKEN;
}

/** base64 → Uint8Array（校验 WebP 魔数：RIFF....WEBP） */
function b64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    if (bin.length < 20 || bin.length > 600 * 1024) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const head = new TextDecoder().decode(bytes.slice(0, 12));
    if (!head.startsWith("RIFF") || !head.includes("WEBP")) return null;
    return bytes;
  } catch {
    return null;
  }
}

/** 校验 base64 WebP；合法则原样返回 base64 字符串（图片以 TEXT 形式存库，规避 D1 BLOB 读写异常） */
function validWebpB64(b64: string): string | null {
  return b64ToBytes(b64) ? b64 : null;
}

/** slug 冲突自动加后缀：travel-guide → travel-guide-2 */
async function uniqueSlug(DB: D1Database, base: string): Promise<string> {
  let slug = base;
  for (let i = 2; i < 100; i++) {
    const found = await DB.prepare("SELECT id FROM blog_posts WHERE slug = ?")
      .bind(slug)
      .first<{ id: number }>();
    if (!found) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  try {
    await migrate(env.DB);
    const admin = isAdmin(request, env);
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.slug, p.title, p.excerpt, p.author, p.created_at, p.updated_at, p.published,
              (SELECT id FROM blog_images WHERE post_id = p.id ORDER BY sort LIMIT 1) AS cover
       FROM blog_posts p ${admin ? "" : "WHERE p.published = 1"}
       ORDER BY p.created_at DESC LIMIT 100`
    )
      .all<{
        id: number; slug: string; title: string; excerpt: string; author: string;
        created_at: number; updated_at: number; published: number; cover: number | null;
      }>();

    return json(
      { success: true, posts: results ?? [] },
      200,
      admin ? "no-store" : "public, max-age=30"
    );
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  if (!isAdmin(request, env)) return json({ success: false, msg: "Unauthorized" }, 401);

  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return json({ success: false, msg: "Invalid request" }, 400);
  }

  const title = clean(data.title, 200);
  const excerpt = clean(data.excerpt, 500);
  const content = typeof data.content === "string" ? data.content.trim().slice(0, 60 * 1024) : "";
  const author = clean(data.author, 80) || "Longview China";
  const published = data.published === false || data.published === 0 ? 0 : 1;
  if (!title || !content) return json({ success: false, msg: "Missing title or content" }, 400);

  const rawImages = Array.isArray(data.images) ? (data.images as ImageInput[]).slice(0, 15) : [];
  const images: { b64: string; alt: string }[] = [];
  for (const img of rawImages) {
    const b64 = validWebpB64(String(img?.data ?? ""));
    if (!b64) return json({ success: false, msg: "Invalid image data" }, 400);
    images.push({ b64, alt: clean(img?.alt, 200) });
  }

  try {
    await migrate(env.DB);
    const now = Date.now();
    const slug = await uniqueSlug(
      env.DB,
      slugify(typeof data.slug === "string" && data.slug ? slugify(data.slug) : slugify(title))
    );

    const result = await env.DB.prepare(
      `INSERT INTO blog_posts (slug, title, excerpt, content, author, created_at, updated_at, published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(slug, title, excerpt, content, author, now, now, published)
      .run();
    const postId = result.meta.last_row_id;

    for (let i = 0; i < images.length; i++) {
      // 图片以 base64 TEXT 存储（D1 BLOB 读写存在空数据异常，TEXT 最稳）
      await env.DB.prepare(
        "INSERT INTO blog_images (post_id, data, alt, sort, created_at) VALUES (?, ?, ?, ?, ?)"
      )
        .bind(postId, images[i].b64, images[i].alt, i, now)
        .run();
    }

    return json({ success: true, slug });
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};
