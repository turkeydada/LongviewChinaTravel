import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Globe, Menu, X } from "lucide-react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { site } from "@/config/site";
import { useI18n } from "@/lib/i18n";
import { LANGS } from "@/lib/locales";

/** 语言切换：当前语言胶囊 + 下拉菜单（7 种语言，不撑爆导航栏） */
function LangSwitcher({ onChange }: { onChange?: () => void }) {
  const { lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const current = LANGS.find((l) => l.id === lang) ?? LANGS[0];

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);

  return (
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={current.label}
        className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-white/80 transition hover:border-white/30 hover:text-white"
      >
        <Globe size={13} strokeWidth={1.8} />
        {current.short}
        <ChevronDown size={11} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full z-50 mt-2 w-40 overflow-hidden rounded-2xl border border-white/10 bg-[#141310]/95 p-1.5 shadow-2xl backdrop-blur"
          >
            {LANGS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  setLang(l.id);
                  setOpen(false);
                  onChange?.();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs transition ${
                  lang === l.id
                    ? "bg-white text-black font-semibold"
                    : "text-white/70 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span>{l.label}</span>
                <span className="text-[10px] opacity-60">{l.short}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * 顶部导航：
 * 左：品牌；中：Leisure travel / Business travel（直达子界面）；
 * 右：Overview（公司介绍）/ Contact（页脚）/ Plan a trip（出行类型选择）/ 语言切换。
 * 移动端折叠为汉堡菜单。
 */
export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const links = [
    { label: t("Overview"), hash: "#intro" },
    { label: t("Contact"), hash: "#contact" },
  ];

  const journeyLinks = [
    { label: t("Leisure travel"), to: "/leisure" },
    { label: t("Business travel"), to: "/business" },
    { label: t("Blog"), to: "/blog" },
  ];

  const scrollTo = (hash: string, delay = 0) => {
    setOpen(false);
    const el = document.querySelector(hash);
    if (!el) return;
    // 抽屉菜单收起时的布局动画会打断浏览器平滑滚动 → 菜单打开时延迟到收合后再滚
    window.setTimeout(() => el.scrollIntoView({ behavior: "smooth" }), delay);
  };

  const handleAnchor = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (location.pathname !== "/") {
      // 子页面：先回主页，再滚动（等页面渲染）
      setOpen(false);
      navigate("/");
      setTimeout(() => scrollTo(hash, 0), 350);
    } else {
      scrollTo(hash, open ? 320 : 0);
    }
  };

  const journeyLinkCls = ({ isActive }: { isActive: boolean }) =>
    `text-xs font-medium uppercase tracking-[0.2em] transition ${
      isActive ? "text-white" : "text-white/60 hover:text-white"
    }`;

  return (
    <motion.header
      initial={{ y: -60, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.8, delay: 0.2 }}
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-500 ${
        scrolled || open ? "border-b border-white/10 bg-black/60 backdrop-blur-xl" : "bg-transparent"
      }`}
    >
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
        <Link to="/" className="flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-wide text-white" onClick={() => setOpen(false)}>
          <img src="/media/logo-mark.png" alt="Longview China Travel logo" className="h-7 w-auto" />
          <span>{site.name}</span>
        </Link>

        {/* 中：两个子界面直达入口（流式布局，避免绝对定位重叠） */}
        <div className="hidden flex-1 items-center justify-center gap-6 whitespace-nowrap md:flex">
          {journeyLinks.map((l) => (
            <NavLink key={l.to} to={l.to} className={journeyLinkCls}>
              {l.label}
            </NavLink>
          ))}
        </div>

        {/* 右：锚点 + Plan a trip + 语言切换 */}
        <div className="hidden shrink-0 items-center gap-4 whitespace-nowrap sm:flex">
          <div className="hidden items-center gap-5 lg:flex">
            {links.map((l) => (
              <a
                key={l.hash}
                href={`/${l.hash}`}
                onClick={handleAnchor(l.hash)}
                className="text-xs font-medium uppercase tracking-[0.2em] text-white/60 transition hover:text-white"
              >
                {l.label}
              </a>
            ))}
          </div>
          <a
            href="/#purpose"
            onClick={handleAnchor("#purpose")}
            className="rounded-full bg-white px-5 py-2 text-xs font-semibold text-black transition hover:bg-white/85"
          >
            {t("Plan a trip")}
          </a>
          <LangSwitcher />
        </div>

        {/* 移动端：语言切换 + 汉堡按钮 */}
        <div className="flex items-center gap-3 sm:hidden">
          <LangSwitcher />
          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setOpen((o) => !o)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-white"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </nav>

      {/* 移动端抽屉菜单 */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-b border-white/10 bg-black/80 backdrop-blur-xl sm:hidden"
          >
            <div className="flex flex-col gap-1 px-6 py-4">
              {journeyLinks.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.2em] transition hover:bg-white/5 ${
                      isActive ? "text-white" : "text-white/70 hover:text-white"
                    }`
                  }
                >
                  {l.label}
                </NavLink>
              ))}
              {links.map((l) => (
                <a
                  key={l.hash}
                  href={`/${l.hash}`}
                  onClick={handleAnchor(l.hash)}
                  className="rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.2em] text-white/70 transition hover:bg-white/5 hover:text-white"
                >
                  {l.label}
                </a>
              ))}
              <a
                href="/#purpose"
                onClick={handleAnchor("#purpose")}
                className="mt-2 rounded-full bg-white px-4 py-3 text-center text-sm font-semibold text-black"
              >
                {t("Plan a trip")}
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
