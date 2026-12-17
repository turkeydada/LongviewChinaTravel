/**
 * 博客专用浅色套件：BlogNavbar / BlogFooter / BlogCta
 * ---------------------------------------------------------------
 * 主站是深色风格，博客按用户要求使用「高级浅色调」（暖米白，不是纯白）。
 * 为避免影响主站深色页面，这里提供独立的浅色导航与页脚，
 * 链接逻辑（锚点回主页再滚动、语言切换）与主站 Navbar/Footer 一致。
 * logo 原图为白色线稿，浅色背景上用 brightness(0) 滤镜转为纯黑线稿。
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronDown, Facebook, Globe, Instagram, Menu, Music2, Phone, X } from "lucide-react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { footer, site } from "@/config/site";
import { useI18n } from "@/lib/i18n";
import { LANGS } from "@/lib/locales";

/** 浅色版语言切换：当前语言胶囊 + 下拉菜单 */
function LangSwitcherLight({ onChange }: { onChange?: () => void }) {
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
        className="flex items-center gap-1.5 rounded-full border border-black/10 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-[#3A382F] transition hover:border-black/30"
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
            className="absolute right-0 top-full z-50 mt-2 w-40 overflow-hidden rounded-2xl border border-black/10 bg-white/95 p-1.5 shadow-xl backdrop-blur"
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
                    ? "bg-[#1C1B17] text-white font-semibold"
                    : "text-[#3A382F] hover:bg-black/5"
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

/** 浅色导航栏（博客页面专用） */
export function BlogNavbar() {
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
    window.setTimeout(() => el.scrollIntoView({ behavior: "smooth" }), delay);
  };

  const handleAnchor = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (location.pathname !== "/") {
      setOpen(false);
      navigate("/");
      setTimeout(() => scrollTo(hash, 0), 350);
    } else {
      scrollTo(hash, open ? 320 : 0);
    }
  };

  const journeyLinkCls = ({ isActive }: { isActive: boolean }) =>
    `text-xs font-medium uppercase tracking-[0.2em] transition ${
      isActive ? "text-[#1C1B17]" : "text-[#8A857A] hover:text-[#1C1B17]"
    }`;

  return (
    <motion.header
      initial={{ y: -60, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.8, delay: 0.2 }}
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-500 ${
        scrolled || open
          ? "border-b border-black/8 bg-[#F4F1EA]/80 backdrop-blur-xl"
          : "bg-transparent"
      }`}
    >
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-wide text-[#1C1B17]"
          onClick={() => setOpen(false)}
        >
          <img
            src="/media/logo-mark.png"
            alt="Longview China Travel logo"
            className="h-7 w-auto brightness-0"
          />
          <span>{site.name}</span>
        </Link>

        <div className="hidden flex-1 items-center justify-center gap-6 whitespace-nowrap md:flex">
          {journeyLinks.map((l) => (
            <NavLink key={l.to} to={l.to} className={journeyLinkCls}>
              {l.label}
            </NavLink>
          ))}
        </div>

        <div className="hidden shrink-0 items-center gap-4 whitespace-nowrap sm:flex">
          <div className="hidden items-center gap-5 lg:flex">
            {links.map((l) => (
              <a
                key={l.hash}
                href={`/${l.hash}`}
                onClick={handleAnchor(l.hash)}
                className="text-xs font-medium uppercase tracking-[0.2em] text-[#8A857A] transition hover:text-[#1C1B17]"
              >
                {l.label}
              </a>
            ))}
          </div>
          <a
            href="/#purpose"
            onClick={handleAnchor("#purpose")}
            className="rounded-full bg-[#1C1B17] px-5 py-2 text-xs font-semibold text-white transition hover:bg-black"
          >
            {t("Plan a trip")}
          </a>
          <LangSwitcherLight />
        </div>

        <div className="flex items-center gap-3 sm:hidden">
          <LangSwitcherLight />
          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setOpen((o) => !o)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 text-[#1C1B17]"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-b border-black/8 bg-[#F4F1EA]/95 backdrop-blur-xl sm:hidden"
          >
            <div className="flex flex-col gap-1 px-6 py-4">
              {journeyLinks.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.2em] transition hover:bg-black/5 ${
                      isActive ? "text-[#1C1B17]" : "text-[#6B675C] hover:text-[#1C1B17]"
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
                  className="rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.2em] text-[#6B675C] transition hover:bg-black/5 hover:text-[#1C1B17]"
                >
                  {l.label}
                </a>
              ))}
              <a
                href="/#purpose"
                onClick={handleAnchor("#purpose")}
                className="mt-2 rounded-full bg-[#1C1B17] px-4 py-3 text-center text-sm font-semibold text-white"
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

/** 浅色页脚（博客页面专用）：结构与主站 Footer 一致 */
export function BlogFooter() {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const goHomeThen = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (location.pathname !== "/") {
      navigate("/");
      setTimeout(() => {
        document.querySelector(hash)?.scrollIntoView({ behavior: "smooth" });
      }, 350);
    } else {
      document.querySelector(hash)?.scrollIntoView({ behavior: "smooth" });
    }
  };

  const quickLinks: { label: string; href?: string; onClick?: (e: React.MouseEvent) => void; to?: string }[] = [
    { label: t("Overview"), href: "/#intro", onClick: goHomeThen("#intro") },
    { label: t("Contact us"), href: "/#contact", onClick: goHomeThen("#contact") },
    { label: t("Leisure travel"), to: "/leisure" },
    { label: t("Business travel"), to: "/business" },
    { label: t("Blog"), to: "/blog" },
    { label: t("Plan a trip"), href: "/#purpose", onClick: goHomeThen("#purpose") },
  ];

  const legalLinks = [
    { label: t("Privacy Policy"), to: "/privacy" },
    { label: t("Terms of Service"), to: "/terms" },
    { label: t("Cookie Policy"), to: "/cookies" },
    { label: t("Refund Policy"), to: "/refund" },
    { label: t("About Us"), to: "/about" },
    { label: t("FAQ"), to: "/faq" },
  ];

  const linkCls = "text-sm text-[#75705F] transition hover:text-[#1C1B17]";

  const socialIcons: Record<string, typeof Facebook> = {
    facebook: Facebook,
    instagram: Instagram,
    tiktok: Music2,
    whatsapp: Phone,
  };

  return (
    <footer className="relative overflow-hidden bg-[#EBE7DD] pt-24 text-[#1C1B17]">
      <div className="mx-auto max-w-6xl px-6">
        <div className="grid gap-10 sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[#8A857A]">{t("Explore")}</p>
            <div className="mt-5 flex flex-col gap-3">
              {quickLinks.map((l) =>
                l.to ? (
                  <Link key={l.label} to={l.to} className={linkCls}>
                    {l.label}
                  </Link>
                ) : (
                  <a key={l.label} href={l.href} onClick={l.onClick} className={linkCls}>
                    {l.label}
                  </a>
                )
              )}
            </div>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[#8A857A]">{t("Legal & Info")}</p>
            <div className="mt-5 flex flex-col gap-3">
              {legalLinks.map((l) => (
                <Link key={l.to} to={l.to} className={linkCls}>
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-col items-center gap-6 border-t border-black/8 py-10 sm:flex-row sm:justify-between">
          <img
            src="/media/logo-mark.png"
            alt="Longview China Travel"
            className="h-10 w-auto brightness-0"
          />
          <p className="text-sm text-[#8A857A]">{site.name}</p>
          <div className="flex items-center gap-3">
            {site.socials.map((s) => {
              const Icon = socialIcons[s.id] ?? Facebook;
              return (
                <a
                  key={s.id}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={s.label}
                  title={s.label}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 text-[#8A857A] transition hover:border-[#1C1B17] hover:text-[#1C1B17]"
                >
                  <Icon size={16} strokeWidth={1.5} />
                </a>
              );
            })}
          </div>
        </div>

        <p className="pb-10 text-center text-xs text-[#A39E92]">{t(footer.note)}</p>
      </div>
    </footer>
  );
}

/** 博客底部行动号召卡片：引导访客回到主页的出行选择区 */
export function BlogCta() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const goPlan = () => {
    navigate("/");
    setTimeout(() => document.querySelector("#purpose")?.scrollIntoView({ behavior: "smooth" }), 350);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-15%" }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-3xl border border-black/8 bg-white/70 px-8 py-12 text-center shadow-[0_20px_60px_-30px_rgba(28,27,23,0.25)]"
    >
      <p className="text-xs uppercase tracking-[0.3em] text-[#8A857A]">Longview China Travel</p>
      <h2 className="mt-4 text-2xl font-semibold tracking-tight text-[#1C1B17] sm:text-3xl">
        {t("Ready to write your own China story?")}
      </h2>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#75705F]">
        {t("We handle every detail — flights, hotels, cars, guides. You just show up.")}
      </p>
      <button
        type="button"
        onClick={goPlan}
        className="group mt-8 inline-flex items-center gap-2 rounded-full bg-[#1C1B17] px-8 py-3 text-sm font-semibold text-white transition hover:bg-black"
      >
        {t("Start planning")}
        <ArrowRight size={15} className="transition group-hover:translate-x-0.5" />
      </button>
    </motion.div>
  );
}
