import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { APP_NAME, APP_TAGLINE, COMPANY_NAME, COMPANY_URL, NAV_LINKS } from "@/lib/constants";

export function Footer() {
  return (
    <footer className="border-t border-white/[0.08] bg-zinc-950">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link href="/" className="flex items-center gap-2">
              <Logo size={32} />
              <span className="text-lg font-semibold tracking-wide">{APP_NAME}</span>
            </Link>
            <p className="mt-4 max-w-md text-sm text-zinc-500">
              {APP_TAGLINE} Developed, owned, and powered by{" "}
              <a href={COMPANY_URL} className="text-sky-400 hover:text-sky-300">
                {COMPANY_NAME}
              </a>
              .
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-zinc-200">Platform</h3>
            <ul className="mt-4 space-y-2">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-zinc-500 hover:text-zinc-200 transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-zinc-200">Account</h3>
            <ul className="mt-4 space-y-2">
              <li>
                <Link href="/login" className="text-sm text-zinc-500 hover:text-zinc-200">
                  Sign in
                </Link>
              </li>
              <li>
                <Link href="/register" className="text-sm text-zinc-500 hover:text-zinc-200">
                  Create account
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="text-sm text-zinc-500 hover:text-zinc-200">
                  Command Center
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-white/[0.06] pt-6 text-xs text-zinc-600">
          © {new Date().getFullYear()} {COMPANY_NAME}. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
