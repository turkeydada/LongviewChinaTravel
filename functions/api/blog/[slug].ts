/// <reference types="@cloudflare/workers-types" />

/**
 * /api/blog/[slug] — 单篇文章读取 / 更新 / 删除
 * ---------------------------------------------------------------
 * GET     公开：已发布文章全文 + 图片 ID 列表（图片经 /api/blog-image?id=N 加载）
 * PUT     管理：更新文章；图片处理 = keepIds（保留的旧图）+ images（新增的 WebP base64）
 * DELETE  管理：删除文章及其图片
 */

interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
  AI?: Ai;
}

type ImageInput = { data: string; alt?: string };

import { translatePost, migrateTranslations } from "../../_translate";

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

function isAdmin(request: Request, env: Env): boolean {
  const token = request.headers.get("X-Admin-Token") ?? "";
  return !!env.ADMIN_TOKEN && token === env.ADMIN_TOKEN;
}

/** 校验 base64 WebP；合法则原样返回 base64 字符串（图片以 TEXT 形式存库，规避 D1 BLOB 读写异常） */
function validWebpB64(b64: string): string | null {
  try {
    const bin = atob(b64);
    if (bin.length < 20 || bin.length > 600 * 1024) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const head = new TextDecoder().decode(bytes.slice(0, 12));
    if (!head.startsWith("RIFF") || !head.includes("WEBP")) return null;
    return b64;
  } catch {
    return null;
  }
}

type PostRow = {
  id: number; slug: string; title: string; excerpt: string; content: string; author: string;
  category: string | null; created_at: number; updated_at: number; published: number;
};

/** 七个板块（与 blog.ts 一致） */
const CATEGORY_IDS = new Set([
  "natural-landscapes",
  "urban-tech",
  "local-cuisine",
  "traditional-culture",
  "travel-tips",
  "business-travel",
  "unique-experiences",
]);

async function getPost(DB: D1Database, slug: string) {
  return DB.prepare("SELECT * FROM blog_posts WHERE slug = ?").bind(slug).first<PostRow>();
}

export const onRequestGet: PagesFunction<Env, "slug"> = async (context) => {
  const { request, env, params } = context;
  const slug = String(params.slug ?? "");
  try {
    const post = await getPost(env.DB, slug);
    if (!post) return json({ success: false, msg: "Not found" }, 404);
    const admin = isAdmin(request, env);
    if (post.published !== 1 && !admin) return json({ success: false, msg: "Not found" }, 404);

    const { results: images } = await env.DB.prepare(
      "SELECT id, alt, sort FROM blog_images WHERE post_id = ? ORDER BY sort"
    )
      .bind(post.id)
      .all<{ id: number; alt: string; sort: number }>();

    let out: PostRow = post;
    // ?lang=xx → 返回对应译文（无译文回退原文）
    const lang = clean(new URL(request.url).searchParams.get("lang"), 10);
    if (lang) {
      try {
        await migrateTranslations(env.DB);
        const tr = await env.DB.prepare(
          "SELECT title, excerpt, content FROM blog_post_translations WHERE post_id = ? AND lang = ?"
        )
          .bind(post.id, lang === "zh" ? "zh-CN" : lang)
          .first<{ title: string; excerpt: string; content: string }>();
        if (tr?.title && tr?.content) {
          out = { ...post, title: tr.title, excerpt: tr.excerpt || post.excerpt, content: tr.content };
        }
      } catch {
        /* 回退原文 */
      }
    }

    return json(
      { success: true, post: { ...out, images: images ?? [] } },
      200,
      "public, max-age=30"
    );
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};

export const onRequestPut: PagesFunction<Env, "slug"> = async (context) => {
  const { request, env, params } = context;
  if (!isAdmin(request, env)) return json({ success: false, msg: "Unauthorized" }, 401);

  const oldSlug = String(params.slug ?? "");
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
  const category = clean(data.category, 40);
  const newSlug = clean(data.slug, 100) || oldSlug;
  if (!title || !content) return json({ success: false, msg: "Missing title or content" }, 400);
  if (!CATEGORY_IDS.has(category)) {
    return json({ success: false, msg: "Category required" }, 400);
  }

  const keepIds = Array.isArray(data.keepIds)
    ? (data.keepIds as unknown[]).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 15)
    : [];
  const rawImages = Array.isArray(data.images) ? (data.images as ImageInput[]).slice(0, 15) : [];
  const images: { b64: string; alt: string }[] = [];
  for (const img of rawImages) {
    const b64 = validWebpB64(String(img?.data ?? ""));
    if (!b64) return json({ success: false, msg: "Invalid image data" }, 400);
    images.push({ b64, alt: clean(img?.alt, 200) });
  }
  if (keepIds.length + images.length > 15) {
    return json({ success: false, msg: "Too many images (max 15)" }, 400);
  }

  try {
    const post = await getPost(env.DB, oldSlug);
    if (!post) return json({ success: false, msg: "Not found" }, 404);

    // slug 改名时检查冲突（排除自身）
    const finalSlug = slugify(newSlug);
    if (finalSlug !== oldSlug) {
      const clash = await env.DB.prepare("SELECT id FROM blog_posts WHERE slug = ? AND id != ?")
        .bind(finalSlug, post.id)
        .first<{ id: number }>();
      if (clash) return json({ success: false, msg: "Slug already in use" }, 409);
    }

    const now = Date.now();
    await env.DB.prepare(
      "UPDATE blog_posts SET slug = ?, title = ?, excerpt = ?, content = ?, author = ?, category = ?, updated_at = ?, published = ? WHERE id = ?"
    )
      .bind(finalSlug, title, excerpt, content, author, category, now, published, post.id)
      .run();

    // 图片：删掉没保留的旧图，追加新图
    if (keepIds.length) {
      await env.DB.prepare(
        `DELETE FROM blog_images WHERE post_id = ? AND id NOT IN (${keepIds.map(() => "?").join(",")})`
      )
        .bind(post.id, ...keepIds)
        .run();
    } else {
      await env.DB.prepare("DELETE FROM blog_images WHERE post_id = ?").bind(post.id).run();
    }

    // 重排保留图顺序 + 追加新图
    let sort = 0;
    for (const id of keepIds) {
      await env.DB.prepare("UPDATE blog_images SET sort = ? WHERE id = ? AND post_id = ?")
        .bind(sort++, id, post.id)
        .run();
    }
    for (const img of images) {
      await env.DB.prepare(
        "INSERT INTO blog_images (post_id, data, alt, sort, created_at) VALUES (?, ?, ?, ?, ?)"
      )
        .bind(post.id, img.b64, img.alt, sort++, now)
        .run();
    }

    // 后台异步重新翻译为其余语言（不阻塞保存；失败不影响文章）
    context.waitUntil(translatePost(env.DB, post.id, title, excerpt, content, env.AI));

    return json({ success: true, slug: finalSlug });
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};

export const onRequestDelete: PagesFunction<Env, "slug"> = async (context) => {
  const { request, env, params } = context;
  if (!isAdmin(request, env)) return json({ success: false, msg: "Unauthorized" }, 401);

  try {
    const post = await getPost(env.DB, String(params.slug ?? ""));
    if (!post) return json({ success: false, msg: "Not found" }, 404);
    await env.DB.prepare("DELETE FROM blog_images WHERE post_id = ?").bind(post.id).run();
    try {
      await env.DB.prepare("DELETE FROM blog_post_translations WHERE post_id = ?").bind(post.id).run();
    } catch {
      /* 表可能尚未创建 */
    }
    await env.DB.prepare("DELETE FROM blog_posts WHERE id = ?").bind(post.id).run();
    return json({ success: true });
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};
