/**
 * 博客管理专属页面（/admin/blog）：
 * 与主控制台分开，避免后台首页过长。登录状态与主控制台共享。
 */
import { ArrowLeft, Newspaper } from "lucide-react";
import { Link } from "react-router-dom";
import AdminGate from "@/components/AdminGate";
import BlogManager from "@/components/AdminBlog";

export default function AdminBlogPage() {
  return (
    <AdminGate>
      <main className="min-h-screen bg-black px-6 py-16 font-sans text-white">
        <div className="mx-auto max-w-4xl">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
                <Newspaper size={26} className="text-neutral-500" />
                博客管理
              </h1>
              <p className="mt-2 text-sm text-neutral-500">
                发布带图文章，访客可在网站 Blog 页面阅读。上传的图片会自动压缩为高清小体积格式。
                文章保存在云端数据库，使用主控制台「云端询盘同步」面板的同一个密码。
              </p>
            </div>
            <Link
              to="/admin"
              className="flex shrink-0 items-center gap-2 text-sm text-neutral-500 hover:text-white"
            >
              <ArrowLeft size={14} /> 返回控制台
            </Link>
          </div>

          <BlogManager />

          {/* 正文格式速查 */}
          <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-6 text-xs leading-relaxed text-neutral-500">
            <p className="font-semibold text-neutral-300">正文格式速查</p>
            <ul className="mt-2 space-y-1">
              <li>· 空行 = 分段</li>
              <li>· 「## 」开头 = 小标题，「- 」开头 = 列表，「**文字**」 = 加粗</li>
              <li>
                · 在两段文字之间单独一行写「[图片2]」= 把第 2 张上传的图片插到这里（[图片3]、[图片4]
                同理；第 1 张是封面，默认显示在文章顶部）
              </li>
              <li>· 不写标记时，图片会自动均匀分布在正文中</li>
            </ul>
          </div>
        </div>
      </main>
    </AdminGate>
  );
}
