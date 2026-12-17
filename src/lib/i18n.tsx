import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { translations, type Lang, LANGS } from "./locales";
import { enqueueCloud } from "./telemetry";

const STORAGE_KEY = "longview-lang";
const ORIGIN = "https://longviewchinatravel.com";

const TITLE_KEY = "Longview China Travel — Tailor-made trips to China";
const DESC_KEY =
  "Inbound leisure travel & business travel, fully tailored——premium travel experiences at approachable prices.";

type I18nValue = {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** 翻译：默认语言(英)直接返回原文；缺失翻译回退英文原文 */
  t: (s: string) => string;
};

const I18nContext = createContext<I18nValue>({
  lang: "en",
  setLang: () => {},
  t: (s) => s,
});

function isLang(v: string | null): v is Lang {
  return !!v && LANGS.some((l) => l.id === v);
}

/** 优先级：URL ?lang= 参数（分享/搜索引擎带语言的链接）→ 本地记忆 → 英语 */
function initialLang(): Lang {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    if (isLang(fromUrl)) return fromUrl;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* ignore */
  }
  return "en";
}

function translate(lang: Lang, s: string): string {
  if (lang === "en" || !s) return s;
  const hit = translations[s];
  if (!hit) return s;
  return (hit as Record<string, string>)[lang] ?? s;
}

/** 按当前语言同步 title / description / og / canonical / hreflang（SEO 多语言） */
function syncHead(lang: Lang) {
  const path = window.location.pathname || "/";
  const url = (l: Lang) => `${ORIGIN}${path}${l === "en" ? "" : `?lang=${l}`}`;

  document.title = translate(lang, TITLE_KEY);
  const desc = translate(lang, DESC_KEY);

  const setMeta = (selector: string, attr: string, key: string, value: string) => {
    let el = document.head.querySelector<HTMLMetaElement>(selector);
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.content = value;
  };
  setMeta('meta[name="description"]', "name", "description", desc);
  setMeta('meta[property="og:title"]', "property", "og:title", translate(lang, TITLE_KEY));
  setMeta('meta[property="og:description"]', "property", "og:description", desc);
  setMeta('meta[property="og:url"]', "property", "og:url", url(lang));

  // canonical：每种语言一个独立 URL
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.appendChild(canonical);
  }
  canonical.href = url(lang);

  // hreflang：7 种语言 + x-default（供 Google 按用户语言展示对应版本）
  document.head
    .querySelectorAll('link[rel="alternate"][hreflang]')
    .forEach((el) => el.remove());
  for (const l of LANGS) {
    const link = document.createElement("link");
    link.rel = "alternate";
    link.hreflang = l.id === "zh" ? "zh-CN" : l.id;
    link.href = url(l.id);
    document.head.appendChild(link);
  }
  const xdef = document.createElement("link");
  xdef.rel = "alternate";
  xdef.hreflang = "x-default";
  xdef.href = url("en");
  document.head.appendChild(xdef);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    syncHead(lang);
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
    // 埋点：记录访客手动切换语言（初始语言不记）
    enqueueCloud({ type: "lang_switch", page: location.pathname || "/", meta: l });
  };

  const t = (s: string): string => translate(lang, s);

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
