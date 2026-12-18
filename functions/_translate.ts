/// <reference types="@cloudflare/workers-types" />

/**
 * _translate.ts — 博客自动翻译共享模块（下划线开头，不参与路由）
 * ---------------------------------------------------------------
 * 结构保真翻译：
 * - 正文先解析成「结构单元」：段落 / ## 小标题 / - 列表行 / [图片N] 插图标记；
 * - 每个单元的纯文本单独翻译，结构符号（##、-、插图标记）不参与翻译、原样保留；
 * - 翻译结果按单元逐条落库（units_json），超时/失败后可从断点继续，不重复消耗配额；
 * - 全部单元译完后按原结构拼装回正文。
 *
 * 配额说明：Workers 单次调用上限 50 个子请求，因此接口按 offset 分页翻译
 *（每页最多 38 个单元 + 标题 + 摘要），长文由后台「翻译」按钮自动循环翻完。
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
      units_json TEXT,
      updated_at INTEGER,
      PRIMARY KEY (post_id, lang)
    )`
  ).run();
  try {
    await DB.prepare("ALTER TABLE blog_post_translations ADD COLUMN units_json TEXT").run();
  } catch {
    /* 列已存在 */
  }
}

/** 检测源语言：汉字占比高即中文原文 */
export function detectSource(content: string): "zh-CN" | "en" {
  const cjk = (content.match(/[一-鿿]/g) ?? []).length;
  return cjk > Math.max(20, content.length * 0.05) ? "zh-CN" : "en";
}

/** 插图标记：单独一行 [图片2] / [image:2] */
const IMG_MARK_BLOCK = /^\[(?:图|图片|image|img)\s*:?\s*\d{1,2}\s*\]$/i;

/** 结构单元：mark 为结构符号（不参与翻译），text 为待译纯文本 */
type Unit = { mark: "" | "## " | "- " | "IMG"; text: string };

function parseUnits(content: string): Unit[] {
  const units: Unit[] = [];
  for (const raw of content.split(/\n{2,}/)) {
    const b = raw.trim();
    if (!b) continue;
    if (IMG_MARK_BLOCK.test(b)) {
      units.push({ mark: "IMG", text: b });
      continue;
    }
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.every((l) => l.startsWith("- "))) {
      for (const l of lines) units.push({ mark: "- ", text: l.slice(2) });
    } else if (lines[0].startsWith("## ")) {
      units.push({ mark: "## ", text: lines.join(" ").slice(3) });
    } else {
      units.push({ mark: "", text: lines.join(" ") });
    }
  }
  return units;
}

/** 按结构把译文单元拼回正文：连续列表行合成一个列表块，段落间空行 */
function assemble(units: Unit[]): string {
  const blocks: string[] = [];
  let listBuf: string[] = [];
  const flush = () => {
    if (listBuf.length) {
      blocks.push(listBuf.join("\n"));
      listBuf = [];
    }
  };
  for (const u of units) {
    if (u.mark === "- ") {
      listBuf.push("- " + u.text);
      continue;
    }
    flush();
    blocks.push(u.mark === "IMG" ? u.text : u.mark + u.text);
  }
  flush();
  return blocks.join("\n\n");
}

/** 简单内容指纹：源文变动时作废旧的单元进度 */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** 单块翻译（Cloudflare Workers AI m2m100）；超长块按行分组递归 */
async function aiChunk(ai: Ai, text: string, sl: string, tl: string): Promise<string> {
  if (text.length > 900) {
    const parts: string[] = [];
    let buf = "";
    for (const word of text.split(/(?<=[。！？.!?])\s*|(?<=\n)/)) {
      if (buf && (buf + word).length > 850) {
        parts.push(buf);
        buf = word;
      } else {
        buf += word;
      }
    }
    if (buf) parts.push(buf);
    const out: string[] = [];
    for (const p of parts) out.push(await aiChunk(ai, p, sl, tl));
    return out.join(" ");
  }
  const res = (await ai.run("@cf/meta/m2m100-1.2b", {
    text,
    source_lang: M2M100_LANG[sl] ?? "english",
    target_lang: M2M100_LANG[tl],
  })) as { translated_text?: string };
  if (!res?.translated_text) throw new Error("empty ai translation");
  return res.translated_text;
}

type UnitState = {
  hash: string;
  title: string;
  excerpt: string;
  texts: (string | null)[];
};

export interface TranslatePageResult {
  done: boolean;
  nextOffset: number;
  totalUnits: number;
  ok: boolean;
  err?: string;
}

const PAGE_UNITS = 38;

/**
 * 分页翻译一种语言：每页最多 38 个正文单元（+ 首页附带标题/摘要）。
 * 进度逐条落库（units_json），可随时中断续翻；全部完成后拼装 content。
 */
export async function translatePostLang(
  DB: D1Database,
  postId: number,
  title: string,
  excerpt: string,
  content: string,
  lang: string,
  ai?: Ai,
  offset = 0
): Promise<TranslatePageResult> {
  await migrateTranslations(DB);
  if (!ai) return { done: false, nextOffset: offset, totalUnits: 0, ok: false, err: "AI binding missing" };

  const src = detectSource(content);
  const units = parseUnits(content);
  const totalUnits = units.length;
  if (lang === src) return { done: true, nextOffset: totalUnits, totalUnits, ok: true };

  // 读取/初始化该语言的进度状态
  let state: UnitState = { hash: hash(content), title: "", excerpt: "", texts: Array(totalUnits).fill(null) };
  try {
    const row = await DB.prepare(
      "SELECT units_json FROM blog_post_translations WHERE post_id = ? AND lang = ?"
    )
      .bind(postId, lang)
      .first<{ units_json: string | null }>();
    if (row?.units_json) {
      const saved = JSON.parse(row.units_json) as UnitState;
      // 源文或结构变了就从头翻
      if (saved.hash === state.hash && saved.texts.length === totalUnits) state = saved;
    }
  } catch {
    /* 状态损坏则从头翻 */
  }

  try {
    // 首页顺带翻标题和摘要
    if (offset === 0) {
      if (!state.title) state.title = await aiChunk(ai, title, src, lang);
      if (excerpt && !state.excerpt) state.excerpt = await aiChunk(ai, excerpt, src, lang);
    }
    const end = Math.min(offset + PAGE_UNITS, totalUnits);
    for (let i = offset; i < end; i++) {
      const u = units[i];
      if (state.texts[i] !== null) continue; // 断点续翻
      state.texts[i] = u.mark === "IMG" ? u.text : await aiChunk(ai, u.text, src, lang);
    }

    const done = state.texts.every((t) => t !== null);
    const finalContent = done
      ? assemble(units.map((u, i) => ({ mark: u.mark, text: state.texts[i] as string })))
      : "";

    await DB.prepare(
      `INSERT INTO blog_post_translations (post_id, lang, title, excerpt, content, units_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(post_id, lang) DO UPDATE SET
         title = excluded.title,
         excerpt = excluded.excerpt,
         content = CASE WHEN excluded.content != '' THEN excluded.content ELSE blog_post_translations.content END,
         units_json = excluded.units_json,
         updated_at = excluded.updated_at`
    )
      .bind(postId, lang, state.title, state.excerpt, finalContent, JSON.stringify(state), Date.now())
      .run();

    return { done, nextOffset: end, totalUnits, ok: true };
  } catch (e) {
    // 出错也尽力落库已完成的单元（state 在内存里，能存多少存多少）
    try {
      await DB.prepare(
        `INSERT INTO blog_post_translations (post_id, lang, title, excerpt, units_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(post_id, lang) DO UPDATE SET
           title = CASE WHEN excluded.title != '' THEN excluded.title ELSE blog_post_translations.title END,
           excerpt = CASE WHEN excluded.excerpt != '' THEN excluded.excerpt ELSE blog_post_translations.excerpt END,
           units_json = excluded.units_json,
           updated_at = excluded.updated_at`
      )
        .bind(postId, lang, state.title, state.excerpt, JSON.stringify(state), Date.now())
        .run();
    } catch {
      /* 忽略 */
    }
    return { done: false, nextOffset: offset, totalUnits, ok: false, err: (e as Error).message };
  }
}

/** 旧接口兼容：发布/更新时的自动翻译——逐语言翻第一页，长文剩余部分由后台按钮续翻 */
export interface TranslateResult {
  lang: string;
  ok: boolean;
  err?: string;
}

export async function translatePost(
  DB: D1Database,
  postId: number,
  title: string,
  excerpt: string,
  content: string,
  ai?: Ai,
  _skipExisting = false,
  _onlyLang?: string
): Promise<TranslateResult[]> {
  const results: TranslateResult[] = [];
  for (const tl of TARGET_LANGS) {
    try {
      const r = await translatePostLang(DB, postId, title, excerpt, content, tl, ai, 0);
      results.push({ lang: tl, ok: r.ok, err: r.err });
    } catch (e) {
      results.push({ lang: tl, ok: false, err: (e as Error).message });
    }
  }
  return results;
}
