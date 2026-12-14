"use client";

import Link from "next/link";
import { Menu, ShoppingBag, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./site-header.module.css";
import { usePathname } from "next/navigation";
import { LiquidMaterial, glassHostClass, glassWordmarkClass } from "@/components/ui/liquid-material";

const links = [
  { href: "/products", label: "SHOP" },
  { href: "/about", label: "ABOUT US" },
  { href: "/ownership", label: "DIGITAL OWNERSHIP" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const titleId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 901px)");
    function closeOnDesktop() { if (desktop.matches) menu.current?.close(); }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  useEffect(() => { menu.current?.close(); }, [pathname]);
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;

  const overHero = pathname === "/";
  return (
    <header className={`site-header ${overHero ? "header-over-hero" : ""} ${styles.header}`}>
      <nav className={`header-glass storefront-nav ${glassHostClass} ${styles.nav}`} data-gp-glass={overHero ? "dark" : "light"} aria-label="Main navigation">
        <LiquidMaterial tone={overHero ? "dark" : "light"} radius={24} show={!menuOpen} />
        <button ref={menuTrigger} className={styles.menuTrigger} type="button" aria-label="Open menu" aria-haspopup="dialog" aria-controls={menuId} aria-expanded={menuOpen} onClick={() => { menu.current?.showModal(); setMenuOpen(true); }}><Menu size={21} aria-hidden="true" /></button>
        <div className={`storefront-nav-links ${styles.desktop}`}>
          {links.map(({ href, label }) => (
            <Link key={href} href={href}
              aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </div>
        <Link href="/" className={`wordmark header-wordmark ${glassWordmarkClass} ${styles.brand}`} aria-label="Garieva Prince home">
          GARIEVA PRINCE
        </Link>
        <div className={`header-actions ${styles.desktop}`}>
          <Link href="/cart" aria-current={pathname === "/cart" ? "page" : undefined}>CART</Link>
          <Link href="/account/profile" aria-current={pathname === "/account/profile" ? "page" : undefined}>PROFILE</Link>
        </div>
        <Link href="/cart" className={styles.bag} aria-label="Shopping bag" aria-current={pathname === "/cart" ? "page" : undefined}><ShoppingBag size={21} aria-hidden="true" /></Link>
      </nav>
      <dialog ref={menu} id={menuId} aria-labelledby={titleId} className={`${styles.menu} ${glassHostClass}`} data-gp-glass="panel"
        onClose={() => { setMenuOpen(false); if (menuTrigger.current?.getClientRects().length) menuTrigger.current.focus(); }}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <LiquidMaterial radius={22} show={menuOpen} />
        <div className={styles.menuContent}>
          <div className={styles.menuHeading}><h2 id={titleId}>Menu</h2>
            <button type="button" autoFocus aria-label="Close menu" onClick={() => menu.current?.close()}><X size={22} aria-hidden="true" /></button>
          </div>
          <nav aria-label="Mobile navigation" className={styles.menuLinks}>
            {[...links, { href: "/account/profile", label: "PROFILE" }].map(({href,label}) => <Link key={href} href={href}
              aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}
              onClick={() => menu.current?.close()}>{label}</Link>)}
          </nav>
        </div>
      </dialog>
    </header>
  );
}
