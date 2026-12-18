/// <reference types="@cloudflare/workers-types" />

/**
 * /api/blog-translate — 后台手动翻译（分页，断点续翻）
 * ---------------------------------------------------------------
 * POST { slug, lang, offset? }（需 X-Admin-Token）
 * 每次调用翻译一种语言的一页（最多 38 个正文单元），返回 done / nextOffset；
 * 调用方循环到 done=true 为止。进度落库，中断后可续翻，不重复消耗配额。
 */

interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
  AI?: Ai;
}

import { translatePostLang } from "../_translate";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const token = request.headers.get("X-Admin-Token") ?? "";
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
    return json({ success: false, msg: "Unauthorized" }, 401);
  }

  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return json({ success: false, msg: "Invalid request" }, 400);
  }
  const slug = typeof data.slug === "string" ? data.slug.trim() : "";
  const lang = typeof data.lang === "string" ? data.lang.trim() : "";
  const offset = Number.isInteger(data.offset) && (data.offset as number) > 0 ? (data.offset as number) : 0;
  if (!slug || !lang) return json({ success: false, msg: "Missing slug or lang" }, 400);

  try {
    const post = await env.DB.prepare("SELECT * FROM blog_posts WHERE slug = ?")
      .bind(slug)
      .first<{ id: number; title: string; excerpt: string; content: string }>();
    if (!post) return json({ success: false, msg: "Not found" }, 404);

    const r = await translatePostLang(
      env.DB, post.id, post.title, post.excerpt, post.content, lang, env.AI, offset
    );
    return json({ success: r.ok, ...r });
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};
