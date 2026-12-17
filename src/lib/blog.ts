/** 博客 API 客户端 + 类型 */

export type BlogListItem = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  category: string | null;
  created_at: number;
  updated_at: number;
  published: number;
  cover: number | null;
};

/** 七大板块（与后端 CATEGORY_IDS 一致） */
export const BLOG_CATEGORIES = [
  { id: "natural-landscapes", labelKey: "Natural Landscapes" },
  { id: "urban-tech", labelKey: "Urban Life & Technology" },
  { id: "local-cuisine", labelKey: "Authentic Local Cuisine" },
  { id: "traditional-culture", labelKey: "Traditional Culture" },
  { id: "travel-tips", labelKey: "Practical Travel Tips" },
  { id: "business-travel", labelKey: "Business Travel" },
  { id: "unique-experiences", labelKey: "Unique Experiences" },
] as const;

export function blogCategoryLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  return BLOG_CATEGORIES.find((c) => c.id === id)?.labelKey ?? null;
}

export type BlogImage = { id: number; alt: string; sort: number };

export type BlogPost = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  author: string;
  category: string | null;
  created_at: number;
  updated_at: number;
  published: number;
  images: BlogImage[];
};

export function blogImageUrl(id: number): string {
  return `/api/blog-image?id=${id}`;
}

export async function fetchBlogList(category?: string, lang?: string): Promise<BlogListItem[]> {
  try {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (lang && lang !== "en") params.set("lang", lang);
    const qs = params.toString();
    const res = await fetch(`/api/blog${qs ? `?${qs}` : ""}`);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && Array.isArray(data.posts)) return data.posts;
  } catch {
    /* 网络错误 → 空列表 */
  }
  return [];
}

/** 搜索结果：标题命中 → 完整条目；正文命中 → 附 snippet、无 excerpt */
export type BlogSearchResult = BlogListItem & {
  match: "title" | "content";
  snippet?: string;
};

export async function searchBlog(q: string, category?: string): Promise<BlogSearchResult[]> {
  try {
    const params = new URLSearchParams({ q });
    if (category) params.set("category", category);
    const res = await fetch(`/api/blog?${params.toString()}`);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && Array.isArray(data.posts)) return data.posts;
  } catch {
    /* 网络错误 → 空列表 */
  }
  return [];
}

export async function fetchBlogPost(slug: string, lang?: string): Promise<BlogPost | null> {
  try {
    const qs = lang && lang !== "en" ? `?lang=${encodeURIComponent(lang)}` : "";
    const res = await fetch(`/api/blog/${encodeURIComponent(slug)}${qs}`);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data.post) return data.post;
  } catch {
    /* 网络错误 → null */
  }
  return null;
}

/** 估算阅读时长（分钟）：英文按 200 词/分钟，中文按 400 字/分钟 */
export function readingMinutes(content: string): number {
  const cjk = (content.match(/[一-鿿]/g) ?? []).length;
  const words = (content.replace(/[一-鿿]/g, " ").match(/\S+/g) ?? []).length;
  return Math.max(1, Math.round(cjk / 400 + words / 200));
}

export function formatBlogDate(ts: number, lang: string): string {
  const d = new Date(ts);
  const locale = {
    zh: "zh-CN",
    it: "it-IT",
    es: "es-ES",
    fr: "fr-FR",
    de: "de-DE",
    pt: "pt-PT",
  }[lang] ?? "en-US";
  return d.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
}

/**
 * 轻量正文渲染器（防 XSS：全部输出为转义文本 + 受控元素）：
 * - 空行分段
 * - "## 标题" 二级标题
 * - "- 项目" 无序列表
 * - **粗体** 行内加粗
 */
export type ContentBlock =
  | { kind: "p"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "img"; index: number }; // 正文插图标记：单独一行 [图片2] / [image:2]，index 为 1 起始

const IMG_MARK = /^\[(?:图|图片|image|img)\s*:?\s*(\d{1,2})\s*\]$/i;

export function parseContent(content: string): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  const paras = content.split(/\n{2,}/);
  for (const para of paras) {
    const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const mark = lines.length === 1 ? IMG_MARK.exec(lines[0]) : null;
    if (mark) {
      blocks.push({ kind: "img", index: Number(mark[1]) });
    } else if (lines.every((l) => l.startsWith("- "))) {
      blocks.push({ kind: "ul", items: lines.map((l) => l.slice(2)) });
    } else if (lines[0].startsWith("## ")) {
      blocks.push({ kind: "h2", text: lines[0].slice(3) });
    } else {
      blocks.push({ kind: "p", text: lines.join(" ") });
    }
  }
  return blocks;
}

/** 把 **bold** 转成分段，供 <strong> 渲染 */
export function boldSegments(text: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  const parts = text.split(/\*\*([^*]+)\*\*/g);
  parts.forEach((p, i) => {
    if (p) out.push({ text: p, bold: i % 2 === 1 });
  });
  return out;
}
