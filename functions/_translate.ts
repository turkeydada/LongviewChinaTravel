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

/** Workers AI m2m100 模型的语言名 */
const M2M100_LANG: Record<string, string> = {
  en: "english",
  "zh-CN": "chinese",
  it: "italian",
  es: "spanish",
  fr: "french",
  de: "german",
  pt: "portuguese",
};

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

/** 把长文本按段落边界切块（谷歌接口上限约 5000，m2m100 模型上下文较短需更小块） */
function chunk(text: string, MAX = 3400): string[] {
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

/** 长文本翻译（谷歌）：分块顺序翻译后拼接 */
export async function gtx(text: string, sl: string, tl: string): Promise<string> {
  const parts = chunk(text);
  const out: string[] = [];
  for (const p of parts) {
    out.push(await gtxChunk(p, sl, tl));
  }
  return out.join("");
}

/** 单块翻译（Cloudflare Workers AI m2m100 多语言互译模型） */
async function aiChunk(ai: Ai, text: string, sl: string, tl: string): Promise<string> {
  const res = (await ai.run("@cf/meta/m2m100-1.2b", {
    text,
    source_lang: M2M100_LANG[sl] ?? "english",
    target_lang: M2M100_LANG[tl],
  })) as { translated_text?: string };
  if (!res?.translated_text) throw new Error("empty ai translation");
  return res.translated_text;
}

/** 长文本翻译（Workers AI）：小块切分顺序翻译后拼接 */
async function aiTranslate(ai: Ai, text: string, sl: string, tl: string): Promise<string> {
  const parts = chunk(text, 800);
  const out: string[] = [];
  for (const p of parts) {
    out.push(await aiChunk(ai, p, sl, tl));
  }
  return out.join("");
}

/** 插图标记：单独一行 [图片2] / [image:2]，翻译时必须原样保留 */
const IMG_MARK_BLOCK = /^\[(?:图|图片|image|img)\s*:?\s*\d{1,2}\s*\]$/i;

/**
 * 正文排版保真翻译：按空行逐段翻译，再用空行拼回。
 * 段落、## 小标题、- 列表、[图片N] 插图标记全部保留原位。
 * （旧版按字符数硬切会把段落间的空行吃掉，译文塌成一整段。）
 */
async function translateFormatted(
  tr1: (text: string) => Promise<string>,
  text: string
): Promise<string> {
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const out: string[] = [];
  for (const b of blocks) {
    if (IMG_MARK_BLOCK.test(b)) {
      out.push(b); // 插图标记不翻译
      continue;
    }
    if (b.length <= 900) {
      out.push(await tr1(b));
      continue;
    }
    // 超长段按行分组翻译，换行拼回（保住列表等行结构）
    const parts: string[] = [];
    let buf = "";
    for (const line of b.split("\n")) {
      if (buf && (buf + "\n" + line).length > 900) {
        parts.push(buf);
        buf = line;
      } else {
        buf = buf ? buf + "\n" + line : line;
      }
    }
    if (buf) parts.push(buf);
    const segs: string[] = [];
    for (const p of parts) segs.push(await tr1(p));
    out.push(segs.join("\n"));
  }
  return out.join("\n\n");
}

export interface TranslateResult {
  lang: string;
  ok: boolean;
  err?: string;
}

/**
 * 翻译一篇文章到全部目标语言并逐语言落库。
 * 优先使用 Cloudflare Workers AI（需在 Pages 绑定 AI）；未绑定时回退谷歌免费接口。
 * 单语言失败不影响其他语言；全部失败也不抛错（调用方通常是 waitUntil 后台任务）。
 * skipExisting=true 时跳过已有译文的语言（用于超时后的补翻，避免重复消耗配额）。
 * 六种语言并行翻译，把总耗时压到最慢的一种语言，规避 30 秒执行上限。
 */
export async function translatePost(
  DB: D1Database,
  postId: number,
  title: string,
  excerpt: string,
  content: string,
  ai?: Ai,
  skipExisting = false,
  onlyLang?: string
): Promise<TranslateResult[]> {
  await migrateTranslations(DB);
  const src = detectSource(content);

  // 已有译文的语言（补翻模式下跳过）
  let existing = new Set<string>();
  if (skipExisting) {
    try {
      const { results: rows } = await DB.prepare(
        "SELECT lang FROM blog_post_translations WHERE post_id = ?"
      )
        .bind(postId)
        .all<{ lang: string }>();
      existing = new Set((rows ?? []).map((r) => r.lang));
    } catch {
      /* 忽略 */
    }
  }

  // 统一的翻译入口：有 AI 绑定走 AI，否则走谷歌
  const tr = (text: string, tl: string): Promise<string> =>
    ai ? aiTranslate(ai, text, src, tl) : gtx(text, src, tl);

  const doLang = async (tl: string): Promise<TranslateResult> => {
    if (tl === src) return { lang: tl, ok: true }; // 源语言无需翻译
    if (existing.has(tl)) return { lang: tl, ok: true }; // 已有译文，跳过
    try {
      const [tTitle, tExcerpt, tContent] = await Promise.all([
        tr(title, tl),
        excerpt ? tr(excerpt, tl) : Promise.resolve(""),
        translateFormatted((t) => tr(t, tl), content),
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
      return { lang: tl, ok: true };
    } catch (e) {
      return { lang: tl, ok: false, err: (e as Error).message };
    }
  };

  // 逐语言顺序执行：Workers 单次调用最多 50 个子请求，并行会在长文时超限
  const langs = onlyLang ? TARGET_LANGS.filter((l) => l === onlyLang) : TARGET_LANGS;
  const results: TranslateResult[] = [];
  for (const tl of langs) {
    results.push(await doLang(tl));
  }
  return results;
}
