import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, BookOpen, Calendar } from "lucide-react";
import { Link } from "react-router-dom";
import { BlogCta, BlogFooter, BlogNavbar } from "@/sections/BlogChrome";
import { useI18n } from "@/lib/i18n";
import {
  blogImageUrl,
  fetchBlogList,
  formatBlogDate,
  type BlogListItem,
} from "@/lib/blog";

const ease: [number, number, number, number] = [0.16, 1, 0.3, 1];

function PostCard({ post, featured, i }: { post: BlogListItem; featured?: boolean; i: number }) {
  const { t, lang } = useI18n();
  return (
    <motion.article
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-10%" }}
      transition={{ duration: 0.7, delay: Math.min(i * 0.08, 0.4), ease }}
      className={featured ? "sm:col-span-2" : ""}
    >
      <Link
        to={`/blog/${post.slug}`}
        className="group block overflow-hidden rounded-3xl border border-black/8 bg-white/70 shadow-[0_10px_40px_-24px_rgba(28,27,23,0.25)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_60px_-24px_rgba(28,27,23,0.35)]"
      >
        <div className={`relative overflow-hidden bg-[#E7E2D6] ${featured ? "aspect-[2/1]" : "aspect-[16/10]"}`}>
          {post.cover ? (
            <img
              src={blogImageUrl(post.cover)}
              alt={post.title}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#EFEAE0] via-[#E7E2D6] to-[#DDD6C6]">
              <BookOpen size={40} strokeWidth={1} className="text-[#1C1B17]/10" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
        </div>
        <div className="p-6">
          <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#8A857A]">
            <Calendar size={12} />
            {formatBlogDate(post.created_at, lang)} · {post.author || "Longview China"}
          </p>
          <h2 className={`mt-3 font-semibold leading-snug tracking-tight text-[#1C1B17] ${featured ? "text-2xl sm:text-3xl" : "text-xl"}`}>
            {post.title}
          </h2>
          {post.excerpt && (
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#75705F]">{post.excerpt}</p>
          )}
          <span className="mt-4 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#1C1B17]/70 transition group-hover:gap-3 group-hover:text-[#1C1B17]">
            {t("Read more")} <ArrowRight size={13} />
          </span>
        </div>
      </Link>
    </motion.article>
  );
}

/** 博客列表（浅色主题）：封面卡片 + 标题/日期/作者，首位文章大图展示，底部引导去规划行程 */
export default function BlogList() {
  const { t } = useI18n();
  const [posts, setPosts] = useState<BlogListItem[] | null>(null);

  useEffect(() => {
    document.title = `Blog · Longview China Travel`;
    fetchBlogList().then(setPosts);
  }, []);

  return (
    <main className="min-h-screen bg-[#F4F1EA] font-sans text-[#1C1B17] antialiased">
      <BlogNavbar />

      <section className="mx-auto max-w-6xl px-6 pt-36 pb-8 sm:pt-44">
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease }}
          className="text-xs font-medium uppercase tracking-[0.3em] text-[#8A857A]"
        >
          {t("Blog")}
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.1, ease }}
          className="mt-4 max-w-2xl text-4xl font-semibold tracking-tight sm:text-6xl"
        >
          {t("Stories from the road")}
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.2, ease }}
          className="mt-4 max-w-xl text-base leading-relaxed text-[#75705F]"
        >
          {t("Travel stories, insider tips and practical guides for your China journey.")}
        </motion.p>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-16">
        {posts === null ? (
          <div className="grid gap-6 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-3xl border border-black/5 bg-black/5" />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-black/15 px-6 py-24 text-center">
            <BookOpen size={36} strokeWidth={1.2} className="mx-auto text-[#A39E92]" />
            <p className="mt-5 text-lg font-medium text-[#3A382F]">{t("No stories yet")}</p>
            <p className="mt-2 text-sm text-[#A39E92]">
              {t("Travel stories are coming soon.")}
            </p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            {posts.map((p, i) => (
              <PostCard key={p.id} post={p} featured={i === 0} i={i} />
            ))}
          </div>
        )}
      </section>

      {/* 引导：读完博客去规划行程 */}
      <section className="mx-auto max-w-6xl px-6 pb-32">
        <BlogCta />
      </section>

      <BlogFooter />
    </main>
  );
}
