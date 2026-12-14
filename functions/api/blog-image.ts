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
      .first<{ data: ArrayBuffer | Uint8Array | null }>();
    if (!row || !row.data) return new Response("Not found", { status: 404 });

    // 兼容 D1 返回 ArrayBuffer 或 Uint8Array 两种形态
    const bytes =
      row.data instanceof Uint8Array
        ? row.data
        : row.data instanceof ArrayBuffer
          ? new Uint8Array(row.data)
          : new Uint8Array(0);
    if (bytes.byteLength === 0) {
      // 历史空数据（早期写入缺陷）→ 明确 404，浏览器直接隐藏破图
      return new Response("Empty image", { status: 404 });
    }

    return new Response(bytes, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "X-Image-Bytes": String(bytes.byteLength),
      },
    });
  } catch {
    return new Response("Database error", { status: 500 });
  }
};
