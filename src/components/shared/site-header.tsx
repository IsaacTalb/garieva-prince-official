"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/products", label: "SHOP" },
  { href: "/about", label: "ABOUT US" },
  { href: "/ownership", label: "DIGITAL OWNERSHIP" },
];

export function SiteHeader() {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;

  return (
    <header className={pathname === "/" ? "site-header header-over-hero" : "site-header"}>
      <nav className="header-glass storefront-nav" aria-label="Main navigation">
        <div className="storefront-nav-links">
          {links.map(({ href, label }) => (
            <Link key={href} href={href}
              aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </div>
        <Link href="/" className="wordmark header-wordmark" aria-label="Garieva Prince home">
          GARIEVA PRINCE
        </Link>
        <div className="header-actions">
          <Link href="/cart" aria-current={pathname === "/cart" ? "page" : undefined}>CART</Link>
          <Link href="/account/profile" aria-current={pathname === "/account/profile" ? "page" : undefined}>PROFILE</Link>
        </div>
      </nav>
    </header>
  );
}
