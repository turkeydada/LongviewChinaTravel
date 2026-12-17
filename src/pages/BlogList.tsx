import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { BlogCta, BlogFooter, BlogNavbar } from "@/sections/BlogChrome";
import { useI18n } from "@/lib/i18n";
import {
  BLOG_CATEGORIES,
  blogCategoryLabel,
  blogImageUrl,
  fetchBlogList,
  formatBlogDate,
  searchBlog,
  type BlogListItem,
  type BlogSearchResult,
} from "@/lib/blog";

const ease: [number, number, number, number] = [0.16, 1, 0.3, 1];
const PAGE_SIZE = 9;

/** 关键词高亮（大小写不敏感） */
function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-sm bg-amber-200/80 px-0.5 text-inherit">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

function CategoryTag({ id }: { id: string | null }) {
  const { t } = useI18n();
  const label = blogCategoryLabel(id);
  if (!label) return null;
  return (
    <span className="inline-block rounded-full bg-[#1C1B17]/5 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6659]">
      {t(label)}
    </span>
  );
}

function PostCard({
  post,
  featured,
  i,
  q,
}: {
  post: BlogListItem;
  featured?: boolean;
  i: number;
  q?: string;
}) {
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
          <div className="absolute left-4 top-4">
            <span className="rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#1C1B17] backdrop-blur">
              {t(blogCategoryLabel(post.category) ?? "Uncategorized")}
            </span>
          </div>
        </div>
        <div className="p-6">
          <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#8A857A]">
            <Calendar size={12} />
            {formatBlogDate(post.created_at, lang)} · {post.author || "Longview China"}
          </p>
          <h2 className={`mt-3 font-semibold leading-snug tracking-tight text-[#1C1B17] ${featured ? "text-2xl sm:text-3xl" : "text-xl"}`}>
            {q ? <Highlight text={post.title} q={q} /> : post.title}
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

/** 正文命中的紧凑搜索结果行 */
function CompactHit({ post, q, i }: { post: BlogSearchResult; q: string; i: number }) {
  const { lang } = useI18n();
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: Math.min(i * 0.05, 0.3), ease }}
    >
      <Link
        to={`/blog/${post.slug}`}
        className="group flex items-start gap-4 rounded-2xl border border-black/8 bg-white/70 px-5 py-4 transition hover:border-black/15 hover:shadow-[0_14px_40px_-24px_rgba(28,27,23,0.35)]"
      >
        {post.cover ? (
          <img
            src={blogImageUrl(post.cover)}
            alt={post.title}
            loading="lazy"
            className="mt-0.5 h-14 w-14 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <div className="mt-0.5 flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#EFEAE0]">
            <BookOpen size={20} strokeWidth={1.2} className="text-[#1C1B17]/20" />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold tracking-tight text-[#1C1B17] group-hover:underline">
              <Highlight text={post.title} q={q} />
            </h3>
            <CategoryTag id={post.category} />
          </div>
          {post.snippet && (
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#75705F]">
              <Highlight text={post.snippet} q={q} />
            </p>
          )}
          <p className="mt-1.5 text-[11px] uppercase tracking-[0.18em] text-[#A39E92]">
            {formatBlogDate(post.created_at, lang)} · {post.author || "Longview China"}
          </p>
        </div>
      </Link>
    </motion.div>
  );
}

/** 分页栏：深色圆角胶囊 + 圆钮页码 */
function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (p: number) => void;
}) {
  const { t } = useI18n();
  if (total <= 1) return null;

  // 页码序列：1 … c-1 c c+1 … n
  const nums: (number | "…")[] = [];
  const push = (v: number | "…") => nums[nums.length - 1] !== v && nums.push(v);
  for (let n = 1; n <= total; n++) {
    if (n === 1 || n === total || Math.abs(n - page) <= 1) push(n);
    else push("…");
  }

  const btn =
    "flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold transition";
  return (
    <nav
      aria-label="pagination"
      className="mt-12 flex items-center justify-center gap-1.5 rounded-full border border-black/8 bg-[#1C1B17] p-2 shadow-[0_18px_50px_-24px_rgba(28,27,23,0.55)] w-fit mx-auto"
    >
      <button
        disabled={page === 1}
        onClick={() => onChange(page - 1)}
        aria-label="previous page"
        className={`${btn} text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent`}
      >
        <ChevronLeft size={16} />
      </button>
      {nums.map((n, i) =>
        n === "…" ? (
          <span key={`e${i}`} className="px-1 text-white/40">
            …
          </span>
        ) : (
          <button
            key={n}
            onClick={() => onChange(n)}
            aria-current={n === page ? "page" : undefined}
            className={`${btn} ${
              n === page
                ? "bg-white text-[#1C1B17]"
                : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {n}
          </button>
        )
      )}
      <button
        disabled={page === total}
        onClick={() => onChange(page + 1)}
        aria-label="next page"
        className={`${btn} text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent`}
      >
        <ChevronRight size={16} />
      </button>
      <span className="hidden pl-3 pr-2 text-xs tracking-wide text-white/40 sm:block">
        {t("Page")} {page} {t("of")} {total}
      </span>
    </nav>
  );
}

/** 博客列表（浅色主题）：板块筛选 + 关键词搜索 + 分页，底部引导去规划行程 */
export default function BlogList() {
  const { t, lang } = useI18n();
  const { cat } = useParams<{ cat: string }>();
  const activeCat = cat ?? null;
  const catValid = !cat || BLOG_CATEGORIES.some((c) => c.id === cat);

  const [posts, setPosts] = useState<BlogListItem[] | null>(null);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState(""); // 输入框草稿
  const [query, setQuery] = useState(""); // 已提交的搜索词
  const [results, setResults] = useState<BlogSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const listTopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = `Blog · Longview China Travel`;
  }, []);

  // 切换板块 → 重置搜索与分页、重新拉列表
  useEffect(() => {
    if (!catValid) return;
    setPosts(null);
    setPage(1);
    setQuery("");
    setDraft("");
    setResults(null);
    fetchBlogList(activeCat ?? undefined, lang).then(setPosts);
  }, [activeCat, catValid, lang]);

  useEffect(() => {
    if (!query) {
      setResults(null);
      return;
    }
    setSearching(true);
    searchBlog(query, activeCat ?? undefined).then((r) => {
      setResults(r);
      setSearching(false);
    });
  }, [query, activeCat]);

  const totalPages = useMemo(
    () => (posts ? Math.max(1, Math.ceil(posts.length / PAGE_SIZE)) : 1),
    [posts]
  );
  const pagePosts = useMemo(
    () => (posts ? posts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : []),
    [posts, page]
  );

  const gotoPage = (p: number) => {
    setPage(p);
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const submitSearch = () => {
    const q = draft.trim();
    if (q) setQuery(q.slice(0, 60));
  };
  const clearSearch = () => {
    setQuery("");
    setDraft("");
    setResults(null);
  };

  if (!catValid) return <Navigate to="/blog" replace />;

  const inSearch = !!query;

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
          {activeCat
            ? t(blogCategoryLabel(activeCat) ?? "Stories from the road")
            : t("Stories from the road")}
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.2, ease }}
          className="mt-4 max-w-xl text-base leading-relaxed text-[#75705F]"
        >
          {t("Travel stories, insider tips and practical guides for your China journey.")}
        </motion.p>

        {/* 搜索栏 */}
        <motion.form
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.3, ease }}
          className="mt-8 flex max-w-xl items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitSearch();
          }}
        >
          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#A39E92]"
            />
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t("Search stories")}
              className="w-full rounded-full border border-black/10 bg-white/80 py-3 pl-11 pr-10 text-sm outline-none backdrop-blur transition placeholder:text-[#A39E92] focus:border-black/25 focus:bg-white"
            />
            {draft && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="clear"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#A39E92] transition hover:bg-black/5 hover:text-[#1C1B17]"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="rounded-full bg-[#1C1B17] px-5 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-white transition hover:bg-black"
          >
            {t("Search stories")}
          </button>
        </motion.form>
      </section>

      {/* 板块胶囊栏 */}
      <section className="mx-auto max-w-6xl px-6 pb-10">
        <div className="-mx-6 overflow-x-auto px-6 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-max items-center gap-2">
            <Link
              to="/blog"
              className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] transition ${
                !activeCat
                  ? "bg-[#1C1B17] text-white"
                  : "border border-black/10 bg-white/60 text-[#6B6659] hover:border-black/25 hover:text-[#1C1B17]"
              }`}
            >
              {t("All")}
            </Link>
            {BLOG_CATEGORIES.map((c) => (
              <Link
                key={c.id}
                to={`/blog/category/${c.id}`}
                className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] transition ${
                  activeCat === c.id
                    ? "bg-[#1C1B17] text-white"
                    : "border border-black/10 bg-white/60 text-[#6B6659] hover:border-black/25 hover:text-[#1C1B17]"
                }`}
              >
                {t(c.labelKey)}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div ref={listTopRef} className="-mt-6 pt-6" />

      <section className="mx-auto max-w-6xl px-6 pb-16">
        {inSearch ? (
          /* ---------- 搜索结果 ---------- */
          <>
            <p className="mb-6 text-sm text-[#75705F]">
              {searching
                ? "…"
                : `${results?.length ?? 0} ${t("results for")} “${query}”`}
              <button
                onClick={clearSearch}
                className="ml-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#1C1B17] underline underline-offset-4 hover:opacity-70"
              >
                {t("Clear search")}
              </button>
            </p>
            {!searching && results && results.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-black/15 px-6 py-24 text-center">
                <Search size={32} strokeWidth={1.2} className="mx-auto text-[#A39E92]" />
                <p className="mt-5 text-lg font-medium text-[#3A382F]">{t("No matching stories")}</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* 标题命中：原卡片 */}
                {results && results.some((r) => r.match === "title") && (
                  <div className="grid gap-6 sm:grid-cols-2">
                    {results
                      .filter((r) => r.match === "title")
                      .map((p, i) => (
                        <PostCard key={p.id} post={p} i={i} q={query} />
                      ))}
                  </div>
                )}
                {/* 正文命中：紧凑行 */}
                <div className="space-y-3">
                  {results
                    ?.filter((r) => r.match === "content")
                    .map((p, i) => (
                      <CompactHit key={p.id} post={p} q={query} i={i} />
                    ))}
                </div>
              </div>
            )}
          </>
        ) : posts === null ? (
          <div className="grid gap-6 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-3xl border border-black/5 bg-black/5" />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-black/15 px-6 py-24 text-center">
            <BookOpen size={36} strokeWidth={1.2} className="mx-auto text-[#A39E92]" />
            <p className="mt-5 text-lg font-medium text-[#3A382F]">{t("No stories yet")}</p>
            <p className="mt-2 text-sm text-[#A39E92]">{t("Travel stories are coming soon.")}</p>
          </div>
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2">
              {pagePosts.map((p, i) => (
                <PostCard key={p.id} post={p} featured={page === 1 && i === 0} i={i} />
              ))}
            </div>
            <Pager page={page} total={totalPages} onChange={gotoPage} />
          </>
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
