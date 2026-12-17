/// <reference types="@cloudflare/workers-types" />

/**
 * /api/blog-translate — 后台手动触发重新翻译
 * ---------------------------------------------------------------
 * POST { slug }（需 X-Admin-Token）：同步执行翻译并返回各语言结果，
 * 用于自动翻译失败后的手动补翻，或想立刻拿到译文时使用。
 */

interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
  AI?: Ai;
}

import { translatePost } from "../_translate";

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
  if (!slug) return json({ success: false, msg: "Missing slug" }, 400);

  try {
    const post = await env.DB.prepare("SELECT * FROM blog_posts WHERE slug = ?")
      .bind(slug)
      .first<{ id: number; title: string; excerpt: string; content: string }>();
    if (!post) return json({ success: false, msg: "Not found" }, 404);

    // 手动触发默认只补缺失的语言（省配额、防超时）；force=true 强制全量重翻；
    // lang 指定单一语言（长文一次一种，避免子请求超限）
    const onlyLang = typeof data.lang === "string" && data.lang ? data.lang : undefined;
    const results = await translatePost(
      env.DB, post.id, post.title, post.excerpt, post.content, env.AI,
      data.force !== true,
      onlyLang
    );
    const failed = results.filter((r) => !r.ok).map((r) => r.lang);
    return json({ success: true, results, failed });
  } catch {
    return json({ success: false, msg: "Database error" }, 500);
  }
};
