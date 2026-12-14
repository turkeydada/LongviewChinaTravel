/**
 * 后台登录门：与 AdminPage 使用同一套密码（localStorage: longview-admin-pw）
 * 和同一个会话标记（sessionStorage: longview-admin-auth）。
 * 在任一后台页面登录后，本次浏览器会话内其他后台页面无需重复登录。
 */
import { useState, type ReactNode } from "react";
import { ArrowLeft, Lock } from "lucide-react";
import { Link } from "react-router-dom";

const DEFAULT_PASSWORD = "longview2026";
const PW_KEY = "longview-admin-pw";
const AUTH_KEY = "longview-admin-auth";

export default function AdminGate({ children }: { children: ReactNode }) {
  const [authed, setAuthed] = useState(sessionStorage.getItem(AUTH_KEY) === "1");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState(false);

  const tryLogin = () => {
    const expected = localStorage.getItem(PW_KEY) ?? DEFAULT_PASSWORD;
    if (password === expected) {
      sessionStorage.setItem(AUTH_KEY, "1");
      setAuthed(true);
    } else {
      setLoginError(true);
    }
  };

  if (authed) return <>{children}</>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-black font-sans text-white">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/5 p-10">
        <Lock size={22} className="text-neutral-500" />
        <h1 className="mt-6 text-2xl font-semibold">Admin Console</h1>
        <p className="mt-2 text-sm text-neutral-500">Enter your password to continue.</p>
        <input
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setLoginError(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && tryLogin()}
          placeholder="Password"
          className="mt-6 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-white/40"
        />
        {loginError && <p className="mt-3 text-sm text-red-400">Wrong password.</p>}
        <button
          onClick={tryLogin}
          className="mt-6 w-full rounded-full bg-white py-3 text-sm font-semibold text-black hover:bg-white/85"
        >
          Sign in
        </button>
        <Link to="/" className="mt-6 flex items-center gap-2 text-sm text-neutral-500 hover:text-white">
          <ArrowLeft size={14} /> Back to site
        </Link>
      </div>
    </main>
  );
}
