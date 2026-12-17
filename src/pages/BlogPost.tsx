import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Calendar, Clock, Facebook, Link2, Music2, Phone } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { BlogCta, BlogFooter, BlogNavbar } from "@/sections/BlogChrome";
import { useI18n } from "@/lib/i18n";
import { trackBlogRead } from "@/lib/telemetry";
import {
  blogCategoryLabel,
  blogImageUrl,
  boldSegments,
  fetchBlogPost,
  formatBlogDate,
  parseContent,
  readingMinutes,
  type BlogPost,
} from "@/lib/blog";

const ease: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** 行内粗体渲染（**bold**） */
function Inline({ text }: { text: string }) {
  return (
    <>
      {boldSegments(text).map((s, i) =>
        s.bold ? <strong key={i} className="font-semibold text-[#1C1B17]">{s.text}</strong> : s.text
      )}
    </>
  );
}

/** 分享按钮组（浅色） */
function ShareRow({ title }: { title: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const url = location.href;
  const text = encodeURIComponent(title);
  const enc = encodeURIComponent(url);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* 剪贴板不可用时静默 */
    }
  };

  const items = [
    { icon: Link2, label: copied ? t("Link copied") : t("Copy link"), onClick: copy },
    { icon: Facebook, label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc}` },
    { icon: Music2, label: "X / Twitter", href: `https://twitter.com/intent/tweet?url=${enc}&text=${text}` },
    { icon: Phone, label: "WhatsApp", href: `https://wa.me/?text=${text}%20${enc}` },
  ];

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs uppercase tracking-[0.25em] text-[#8A857A]">{t("Share")}</span>
      {items.map((it) => {
        const Icon = it.icon;
        const cls =
          "flex h-10 w-10 items-center justify-center rounded-full border border-black/12 text-[#8A857A] transition hover:border-[#1C1B17] hover:text-[#1C1B17]";
        return it.href ? (
          <a key={it.label} href={it.href} target="_blank" rel="noreferrer" aria-label={it.label} title={it.label} className={cls}>
            <Icon size={15} strokeWidth={1.5} />
          </a>
        ) : (
          <button key={it.label} type="button" onClick={it.onClick} aria-label={it.label} title={it.label} className={cls}>
            <Icon size={15} strokeWidth={1.5} />
          </button>
        );
      })}
    </div>
  );
}

/** 正文插图（标记定位或自动穿插共用） */
function Figure({ img, title, ratio = "aspect-[16/9]" }: { img: { id: number; alt: string }; title: string; ratio?: string }) {
  return (
    <motion.figure
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-10%" }}
      transition={{ duration: 0.8, ease }}
      className="my-12"
    >
      <img
        src={blogImageUrl(img.id)}
        alt={img.alt || title}
        loading="lazy"
        className={`${ratio} w-full rounded-3xl object-cover shadow-[0_20px_50px_-30px_rgba(28,27,23,0.4)]`}
      />
      {img.alt && (
        <figcaption className="mt-3 text-center text-xs text-[#A39E92]">{img.alt}</figcaption>
      )}
    </motion.figure>
  );
}

/** 文章页（浅色主题）：封面大图 + 标题元信息 + 正文（图片穿插）+ 分享 + Start planning CTA */
export default function BlogPostPage() {
  const { slug = "" } = useParams();
  const { t, lang } = useI18n();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    setPost(null);
    setNotFound(false);
    // 按当前界面语言拉取译文（无译文时后端自动回退原文）
    fetchBlogPost(slug, lang).then((p) => {
      if (p) {
        setPost(p);
        document.title = `${p.title} · Longview China Travel`;
      } else {
        setNotFound(true);
      }
    });
    return () => {
      document.title = "Longview China Travel";
    };
  }, [slug, lang]);

  // JSON-LD：让 Google 把文章识别为 Article（富媒体摘要）。
  // 单独挂在 post 上，组件卸载或切文章时移除，避免残留重复 schema。
  useEffect(() => {
    if (!post) return;
    const ld = document.createElement("script");
    ld.type = "application/ld+json";
    ld.id = "blog-jsonld";
    ld.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Article",
      headline: post.title,
      description: post.excerpt,
      author: { "@type": "Organization", name: post.author || "Longview China" },
      publisher: {
        "@type": "Organization",
        name: "Longview China Travel",
        logo: { "@type": "ImageObject", url: "https://longviewchinatravel.com/media/logo-full.png" },
      },
      datePublished: new Date(post.created_at).toISOString(),
      dateModified: new Date(post.updated_at).toISOString(),
      image: post.images.length
        ? `https://longviewchinatravel.com${blogImageUrl(post.images[0].id)}`
        : undefined,
    });
    document.head.appendChild(ld);
    return () => {
      ld.remove();
    };
  }, [post]);

  // 阅读统计：进入记一次阅读，离开页面时上报停留时长
  useEffect(() => {
    if (!post) return;
    return trackBlogRead(post.slug);
  }, [post]);

  const blocks = useMemo(() => (post ? parseContent(post.content) : []), [post]);
  const minutes = useMemo(() => (post ? readingMinutes(post.content) : 0), [post]);
  /** 正文里被 [图片N] 标记引用的图片序号（1 起始） */
  const referenced = useMemo(() => {
    const s = new Set<number>();
    blocks.forEach((b) => b.kind === "img" && s.add(b.index));
    return s;
  }, [blocks]);

  /** 封面：第 1 张图。若作者在正文里用 [图片1] 手动放置了首图，则不再重复显示封面 */
  const showHero = !!post && post.images.length > 0 && !referenced.has(1);

  /** 未被标记引用的图片（不含封面）→ 按段落间隔自动穿插 */
  const bodyImages = useMemo(
    () => (post?.images ?? []).filter((_, i) => i > 0 && !referenced.has(i + 1)),
    [post, referenced]
  );

  const imageSlots = useMemo(() => {
    if (!bodyImages.length || !blocks.length) return new Map<number, number>();
    const map = new Map<number, number>(); // 段落索引 → 图片索引（在该段落后插入）
    const step = Math.max(1, Math.floor(blocks.length / (bodyImages.length + 1)));
    bodyImages.forEach((_, i) => {
      const at = Math.min(blocks.length - 1, step * (i + 1) - 1);
      map.set(at, i);
    });
    return map;
  }, [blocks, bodyImages]);

  return (
    <main className="min-h-screen bg-[#F4F1EA] font-sans text-[#1C1B17] antialiased">
      <BlogNavbar />

      {notFound ? (
        <section className="mx-auto flex max-w-6xl flex-col items-center px-6 pt-56 pb-40 text-center">
          <p className="text-4xl font-semibold">404</p>
          <p className="mt-3 text-[#8A857A]">{t("Story not found")}</p>
          <Link to="/blog" className="mt-8 inline-flex items-center gap-2 text-sm text-[#1C1B17]/70 transition hover:text-[#1C1B17]">
            <ArrowLeft size={14} /> {t("Back to blog")}
          </Link>
        </section>
      ) : !post ? (
        <section className="mx-auto max-w-3xl px-6 pt-44 pb-40">
          <div className="h-96 animate-pulse rounded-3xl bg-black/5" />
        </section>
      ) : (
        <>
          {/* 封面 + 标题 */}
          <section className="mx-auto max-w-3xl px-6 pt-36 sm:pt-44">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/blog" className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.25em] text-[#8A857A] transition hover:text-[#1C1B17]">
                <ArrowLeft size={13} /> {t("Back to blog")}
              </Link>
              {post.category && blogCategoryLabel(post.category) && (
                <Link
                  to={`/blog/category/${post.category}`}
                  className="rounded-full border border-black/10 bg-white/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6659] transition hover:border-black/25 hover:text-[#1C1B17]"
                >
                  {t(blogCategoryLabel(post.category) as string)}
                </Link>
              )}
            </div>
            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, ease }}
              className="mt-6 text-3xl font-semibold leading-tight tracking-tight sm:text-5xl"
            >
              {post.title}
            </motion.h1>
            {post.excerpt && (
              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, delay: 0.1, ease }}
                className="mt-4 text-base leading-relaxed text-[#75705F] sm:text-lg"
              >
                {post.excerpt}
              </motion.p>
            )}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8, delay: 0.2 }}
              className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-black/10 pb-8"
            >
              <span className="flex items-center gap-2.5">
                <img src="/media/author-avatar.png" alt="" className="h-8 w-8 rounded-full border border-black/10 bg-white object-cover" />
                <span className="text-sm font-medium">{post.author || "Longview China"}</span>
              </span>
              <span className="flex items-center gap-1.5 text-sm text-[#8A857A]">
                <Calendar size={13} /> {formatBlogDate(post.created_at, lang)}
              </span>
              <span className="flex items-center gap-1.5 text-sm text-[#8A857A]">
                <Clock size={13} /> {minutes} {t("min read")}
              </span>
            </motion.div>
          </section>

          {/* 首图（若正文已用 [图片1] 标记放置则不重复显示） */}
          {showHero && (
            <motion.figure
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 0.25, ease }}
              className="mx-auto mt-12 max-w-5xl px-6"
            >
              <img
                src={blogImageUrl(post.images[0].id)}
                alt={post.images[0].alt || post.title}
                className="aspect-[16/9] w-full rounded-3xl object-cover shadow-[0_30px_80px_-40px_rgba(28,27,23,0.45)]"
              />
              {post.images[0].alt && (
                <figcaption className="mt-3 text-center text-xs text-[#A39E92]">{post.images[0].alt}</figcaption>
              )}
            </motion.figure>
          )}

          {/* 正文（图片按标记定位，未标记的自动穿插） */}
          <article className="mx-auto mt-16 max-w-3xl px-6 text-[17px] leading-8 text-[#3A382F]">
            {blocks.map((b, i) => (
              <div key={i}>
                {b.kind === "h2" && (
                  <h2 className="mt-12 mb-5 text-2xl font-semibold tracking-tight text-[#1C1B17]">
                    <Inline text={b.text} />
                  </h2>
                )}
                {b.kind === "p" && (
                  <p className="mb-7">
                    <Inline text={b.text} />
                  </p>
                )}
                {b.kind === "ul" && (
                  <ul className="mb-7 list-disc space-y-2 pl-6 marker:text-[#A39E92]">
                    {b.items.map((it, j) => (
                      <li key={j}>
                        <Inline text={it} />
                      </li>
                    ))}
                  </ul>
                )}
                {b.kind === "img" && post.images[b.index - 1] && (
                  <Figure img={post.images[b.index - 1]} title={post.title} />
                )}
                {imageSlots.has(i) && bodyImages[imageSlots.get(i)!] && (
                  <Figure img={bodyImages[imageSlots.get(i)!]} title={post.title} />
                )}
              </div>
            ))}

            {/* 图片多于段落间隔时，把剩余图片放到文末 */}
            {bodyImages.slice(imageSlots.size).length > 0 && (
              <div className="my-12 grid gap-6 sm:grid-cols-2">
                {bodyImages.slice(imageSlots.size).map((img) => (
                  <Figure key={img.id} img={img} title={post.title} ratio="aspect-[4/3]" />
                ))}
              </div>
            )}
          </article>

          {/* 分享 + 更新时间 */}
          <section className="mx-auto max-w-3xl px-6">
            <div className="flex flex-col gap-5 border-t border-black/10 pt-10 sm:flex-row sm:items-center sm:justify-between">
              <ShareRow title={post.title} />
              {post.updated_at > post.created_at + 60_000 && (
                <p className="text-xs text-[#A39E92]">
                  {t("Updated")} {formatBlogDate(post.updated_at, lang)}
                </p>
              )}
            </div>
          </section>

          {/* Start planning CTA */}
          <section className="mx-auto max-w-3xl px-6 pt-20 pb-32">
            <BlogCta />
          </section>
        </>
      )}

      <BlogFooter />
    </main>
  );
}
