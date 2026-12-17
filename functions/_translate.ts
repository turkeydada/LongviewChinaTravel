/// <reference types="@cloudflare/workers-types" />

/**
 * _translate.ts — 博客自动翻译共享模块（下划线开头，不参与路由）
 * ---------------------------------------------------------------
 * 原理：调用谷歌翻译的免费公开接口（client=gtx，无需密钥、无需额外配置），
 * 把文章标题 / 摘要 / 正文翻译为其余语言，逐语言存入 blog_post_translations。
 * 任何一步失败都只跳过该语言，绝不影响文章本身的发布。
 *
 * 源语言检测：正文中汉字占比高 → 源为中文，否则视为英文。
 * 目标语言：zh-CN / it / es / fr / de / pt（跳过源语言本身）。
 */

export const TARGET_LANGS = ["zh-CN", "it", "es", "fr", "de", "pt"] as const;

export async function migrateTranslations(DB: D1Database) {
  await DB.prepare(
    `CREATE TABLE IF NOT EXISTS blog_post_translations (
      post_id INTEGER NOT NULL,
      lang TEXT NOT NULL,
      title TEXT,
      excerpt TEXT,
      content TEXT,
      updated_at INTEGER,
      PRIMARY KEY (post_id, lang)
    )`
  ).run();
}

/** 检测源语言：汉字占比高即中文原文 */
export function detectSource(content: string): "zh-CN" | "en" {
  const cjk = (content.match(/[一-鿿]/g) ?? []).length;
  return cjk > Math.max(20, content.length * 0.05) ? "zh-CN" : "en";
}

/** 把长文本按段落边界切成 ≤3400 字符的块（接口单次上限约 5000） */
function chunk(text: string): string[] {
  const MAX = 3400;
  if (text.length <= MAX) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest.length > MAX) {
    let cut = rest.lastIndexOf("\n", MAX);
    if (cut < MAX * 0.5) cut = rest.lastIndexOf("。", MAX);
    if (cut < MAX * 0.5) cut = rest.lastIndexOf(". ", MAX);
    if (cut < MAX * 0.5) cut = MAX;
    out.push(rest.slice(0, cut + 1));
    rest = rest.slice(cut + 1);
  }
  if (rest.trim()) out.push(rest);
  return out;
}

/** 单块翻译（谷歌免费接口）；失败抛错（带响应摘要便于排障），由调用方决定跳过 */
async function gtxChunk(text: string, sl: string, tl: string): Promise<string> {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx&dt=t" +
    `&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; LongviewBot/1.0)" },
    });
  } catch (e) {
    throw new Error(`fetch: ${(e as Error).message}`);
  }
  if (!res.ok) {
    const body = (await res.text().catch(() => "")).slice(0, 80);
    throw new Error(`http ${res.status}: ${body}`);
  }
  const data = (await res.json()) as unknown[];
  const segs = data?.[0] as [string, string][] | undefined;
  if (!Array.isArray(segs)) throw new Error("bad translate payload");
  return segs.map((s) => s?.[0] ?? "").join("");
}

/** 长文本翻译：分块顺序翻译后拼接 */
export async function gtx(text: string, sl: string, tl: string): Promise<string> {
  const parts = chunk(text);
  const out: string[] = [];
  for (const p of parts) {
    out.push(await gtxChunk(p, sl, tl));
  }
  return out.join("");
}

export interface TranslateResult {
  lang: string;
  ok: boolean;
  err?: string;
}

/**
 * 翻译一篇文章到全部目标语言并逐语言落库。
 * 单语言失败不影响其他语言；全部失败也不抛错（调用方通常是 waitUntil 后台任务）。
 */
export async function translatePost(
  DB: D1Database,
  postId: number,
  title: string,
  excerpt: string,
  content: string
): Promise<TranslateResult[]> {
  await migrateTranslations(DB);
  const src = detectSource(content);
  const results: TranslateResult[] = [];

  for (const tl of TARGET_LANGS) {
    if (tl === src) {
      results.push({ lang: tl, ok: true }); // 源语言无需翻译
      continue;
    }
    try {
      const [tTitle, tExcerpt, tContent] = await Promise.all([
        gtx(title, src, tl),
        excerpt ? gtx(excerpt, src, tl) : Promise.resolve(""),
        gtx(content, src, tl),
      ]);
      if (!tTitle || !tContent) throw new Error("empty translation");
      await DB.prepare(
        `INSERT INTO blog_post_translations (post_id, lang, title, excerpt, content, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(post_id, lang) DO UPDATE SET
           title = excluded.title,
           excerpt = excluded.excerpt,
           content = excluded.content,
           updated_at = excluded.updated_at`
      )
        .bind(postId, tl, tTitle, tExcerpt, tContent, Date.now())
        .run();
      results.push({ lang: tl, ok: true });
    } catch (e) {
      results.push({ lang: tl, ok: false, err: (e as Error).message });
    }
  }
  return results;
}
