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

/** 把数据库里的图片字段转成字节：新数据是 base64 TEXT；防御性兼容 ArrayBuffer / Uint8Array / 数字数组 */
function toBytes(raw: unknown): Uint8Array | null {
  if (typeof raw === "string" && raw.length > 16) {
    try {
      const bin = atob(raw);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    } catch {
      return null;
    }
  }
  if (raw instanceof Uint8Array) return raw.byteLength ? raw : null;
  if (raw instanceof ArrayBuffer) return raw.byteLength ? new Uint8Array(raw) : null;
  if (Array.isArray(raw) && raw.length) return new Uint8Array(raw as number[]);
  return null;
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
      .first<{ data: unknown }>();
    const bytes = row ? toBytes(row.data) : null;
    if (!bytes) return new Response("Not found", { status: 404 });

    return new Response(bytes, {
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
