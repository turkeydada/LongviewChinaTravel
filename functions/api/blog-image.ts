/// <reference types="@cloudflare/workers-types" />

/**
 * /api/blog-image?id=N — 博客图片二进制服务
 * ---------------------------------------------------------------
 * D1 里存的是前端已压缩的 WebP（≤600KB），这里只做长缓存输出。
 * 图片不可变 → Cache-Control 一年 + immutable，CDN 边缘缓存。
 */

interface Env {
  DB: D1Database;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  const id = Number(url.searchParams.get("id") ?? 0);
  if (!Number.isInteger(id) || id <= 0) {
    return new Response("Bad request", { status: 400 });
  }

  try {
    const row = await env.DB.prepare("SELECT data FROM blog_images WHERE id = ?")
      .bind(id)
      .first<{ data: ArrayBuffer }>();
    if (!row || !row.data) return new Response("Not found", { status: 404 });

    return new Response(row.data, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Database error", { status: 500 });
  }
};
