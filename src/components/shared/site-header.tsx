"use client";

import Link from "next/link";
import { ArrowUpRight, Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LiquidMaterial, glassHostClass, glassWordmarkClass } from "@/components/ui/liquid-material";
import styles from "./site-header.module.css";

const links = [
  { href: "/products", label: "Shop all" },
  { href: "/collections", label: "Collections" },
  { href: "/drops", label: "New drops" },
  { href: "/about", label: "About us" },
  { href: "/ownership", label: "Digital ownership" },
  { href: "/account/profile", label: "Profile" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const titleId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { menu.current?.close(); }, [pathname]);
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;

  // Native in-page navigation keeps the current query and focuses the existing input.
  const searchIcon = <Search size={19} aria-hidden="true" />;
  const search = pathname === "/products"
    ? <a href="#catalog-search" aria-label="Search products">{searchIcon}</a>
    : <Link href="/products#catalog-search" aria-label="Search products">{searchIcon}</Link>;

  return (
    <header className={`site-header ${styles.header}`}>
      <nav className={styles.nav} aria-label="Main navigation">
        <div className={`${styles.island} ${glassHostClass}`} data-gp-glass="light">
          <LiquidMaterial radius={27} show={!menuOpen} tone="ice" />
          <button ref={menuTrigger} type="button" aria-label="Open menu" aria-haspopup="dialog" aria-controls={menuId} aria-expanded={menuOpen}
            onClick={() => { menu.current?.showModal(); setMenuOpen(true); }}>
            <Menu size={20} aria-hidden="true" /><span>Menu</span>
          </button>
          {search}
        </div>
        <Link href="/" className={`${glassWordmarkClass} ${styles.brand}`} aria-label="Garieva Prince home">
          GARIEVA PRINCE
        </Link>
        <div className={`${styles.island} ${glassHostClass}`} data-gp-glass="light">
          <LiquidMaterial radius={27} show={!menuOpen} tone="ice" />
          <Link href="/account/profile" aria-label="Profile" aria-current={pathname === "/account/profile" ? "page" : undefined}>
            <UserRound size={19} aria-hidden="true" />
          </Link>
          <Link href="/cart" aria-label="Shopping bag" aria-current={pathname === "/cart" ? "page" : undefined}>
            <ShoppingBag size={19} aria-hidden="true" /><span>Bag</span>
          </Link>
        </div>
      </nav>
      <dialog ref={menu} id={menuId} aria-labelledby={titleId} className={`${styles.menu} ${glassHostClass}`} data-gp-glass="panel"
        onClose={() => { setMenuOpen(false); if (menuTrigger.current?.getClientRects().length) menuTrigger.current.focus({ preventScroll: true }); }}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <LiquidMaterial radius={28} show={menuOpen} tone="ice" />
        <div className={styles.menuContent}>
          <div className={styles.menuHeading}><h2 id={titleId}>Menu</h2>
            <button type="button" autoFocus aria-label="Close menu" onClick={() => menu.current?.close()}><X size={22} aria-hidden="true" /></button>
          </div>
          <nav aria-label="Store sections" className={styles.menuLinks}>
            {links.map(({href,label}) => <Link key={href} href={href}
              aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}
              onClick={() => menu.current?.close()}><span>{label}</span><ArrowUpRight size={16} aria-hidden="true" /></Link>)}
          </nav>
        </div>
      </dialog>
    </header>
  );
}
