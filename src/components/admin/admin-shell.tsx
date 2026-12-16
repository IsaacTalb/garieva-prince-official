"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Toaster } from "sonner";
import { AdminInstall } from "./admin-install";
import styles from "./admin-workspace.module.css";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import {
  Activity,
  ArrowUpRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  Image,
  Boxes,
  CreditCard,
  Layers,
  LayoutDashboard,
  Menu,
  PanelTop,
  Nfc,
  Package,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Store,
  Tag,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

const groups = [
  {
    title: "Workspace",
    items: [
      { title: "Overview", href: "/admin", icon: LayoutDashboard },
      { title: "Stock room", href: "/admin/stock-room", icon: Boxes },
      { title: "Fulfillment", href: "/admin/fulfillment", icon: Package },
      { title: "Sales reports", href: "/admin/reports", icon: Activity },
    ],
  },
  {
    title: "Catalog",
    items: [
      { title: "Products", href: "/admin/products", icon: Package },
      { title: "Inventory", href: "/admin/inventory", icon: Boxes },
      { title: "Categories", href: "/admin/categories", icon: Tag },
      { title: "Collections", href: "/admin/collections", icon: Layers },
      { title: "New Drops", href: "/admin/drops", icon: ShoppingBag },
    ],
  },
  {
    title: "Sales & clients",
    items: [
      { title: "Orders", href: "/admin/orders", icon: ShoppingBag },
      { title: "Restock", href: "/admin/restock", icon: Bell },
      { title: "Payments", href: "/admin/payments", icon: CreditCard },
      { title: "Customers", href: "/admin/customers", icon: Users },
      { title: "Users", href: "/admin/users", icon: UserRound },
      { title: "Transfers", href: "/admin/transfers", icon: Layers },
    ],
  },
  {
    title: "Administration",
    items: [
      { title: "NFC inventory", href: "/admin/nfc", icon: Nfc },
      { title: "Website settings", href: "/admin/settings", icon: Settings },
      { title: "Homepage content", href: "/admin/homepage-content", icon: Image },
      { title: "Activity", href: "/admin/activity", icon: Activity },
      { title: "Admins", href: "/admin/admins", icon: Shield },
      { title: "Staff access", href: "/admin/staff-access", icon: Shield },
    ],
  },
];

const fullAccessDock = ["/admin", "/admin/orders", "/admin/inventory"];
const limitedAccessDock = ["/admin", "/admin/stock-room", "/admin/fulfillment", "/admin/reports"];

export function AdminShell({ children, allowedHrefs, canManageStaff = false }: {
  children: ReactNode;
  allowedHrefs?: readonly string[];
  canManageStaff?: boolean;
}) {
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const visibleGroups = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        (item.href !== "/admin/staff-access" || canManageStaff) &&
        (!allowedHrefs || allowedHrefs.includes(item.href)),
      ),
    }))
    .filter((group) => group.items.length > 0);
  const items = visibleGroups.flatMap((group) => group.items);
  const term = search.trim().toLocaleLowerCase();
  const filteredGroups = isCollapsed && !mobileOpen ? visibleGroups : visibleGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.title.toLocaleLowerCase().includes(term)),
    }))
    .filter((group) => group.items.length > 0);
  const currentItem = items.find((item) =>
    item.href === "/admin"
      ? pathname === item.href || pathname === "/admin/overview"
      : pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  const dockItems = (allowedHrefs ? limitedAccessDock : fullAccessDock)
    .flatMap((href) => items.filter((item) => item.href === href))
    .slice(0, 4);

  useEffect(() => {
    mobileMenu.current?.removeAttribute("open");
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function closeOnOutside(event: PointerEvent) {
      const menu = mobileMenu.current;
      if (menu && event.target instanceof Node && !menu.contains(event.target)) {
        menu.removeAttribute("open");
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      mobileMenu.current?.removeAttribute("open");
      mobileMenu.current?.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileOpen]);
  const nav = (mobile = false) => (
    <nav aria-label={mobile ? "Mobile administration" : "Administration"}>
      {filteredGroups.map((group) => (
        <div className="admin-nav-group" key={group.title}>
          <p className="admin-nav-label">{group.title}</p>
          {group.items.map((item) => (
            <Link
              href={item.href}
              key={item.href}
              aria-label={item.title}
              title={isCollapsed && !mobile ? item.title : undefined}
              aria-current={currentItem?.href === item.href ? "page" : undefined}
              onClick={mobile ? (event) => event.currentTarget.closest("details")?.removeAttribute("open") : undefined}
            >
              <item.icon size={17} strokeWidth={1.8} aria-hidden="true" />
              <span>{item.title}</span>
            </Link>
          ))}
        </div>
      ))}
      {filteredGroups.length === 0 && <p className="admin-nav-empty">No matching sections.</p>}
    </nav>
  );

  return (
    <div className={`admin-shell ${styles.shell}`} data-admin-menu-open={mobileOpen}>
      <aside className={`admin-sidebar${isCollapsed ? ` ${styles.collapsed}` : ""} ${glassHostClass}`} data-gp-glass="panel" aria-label="Admin workspace">
        <LiquidMaterial radius={0} viewport="desktop" />
        <Link className="admin-sidebar-brand" href="/admin">
          <span className="admin-brand-mark">GP</span>
          <span className="admin-brand-copy"><strong>GARIEVA PRINCE</strong><small>CONTROL ROOM</small></span>
        </Link>
        <button type="button" onClick={() => setIsCollapsed((value) => !value)}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!isCollapsed} className={styles.sidebarToggle}>
          {isCollapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}
        </button>
        <label className="admin-sidebar-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Find an admin section</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder="Find a section"
          />
        </label>
        {nav()}
        <div className="admin-sidebar-footer">
          <span className="admin-status-dot" aria-hidden="true" />
          <span>Admin workspace</span>
          <span className="admin-sidebar-footer-mark">GP</span>
        </div>
      </aside>
      <div className={`admin-main ${styles.main}`} data-staff-dock={dockItems.length > 0}>
        <header className={`admin-topbar ${styles.topbar}`}>
          <details ref={mobileMenu} className="admin-mobile-nav" onToggle={(event) => setMobileOpen(event.currentTarget.open)}>
            <summary aria-label="Open administration menu"><Menu size={19} /></summary>
            <div className={`admin-mobile-panel ${glassHostClass}`} data-gp-glass="panel">
              <LiquidMaterial show={mobileOpen} radius={18} />
              <Link className="admin-mobile-brand" href="/admin" onClick={() => mobileMenu.current?.removeAttribute("open")}>GP <span>Admin</span></Link>
              <label className="admin-sidebar-search">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Find an admin section</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                  placeholder="Find a section"
                />
              </label>
              {nav(true)}
            </div>
          </details>
          <div className="admin-breadcrumbs">
            <Link href="/admin" className={styles.workspaceLabel}><PanelTop size={15} aria-hidden="true" /> Workspace</Link>
            {currentItem && currentItem.href !== "/admin" && (
              <>
                <span aria-hidden="true">/</span>
                <span aria-current="page">{currentItem.title}</span>
              </>
            )}
          </div>
          <div className="admin-topbar-actions">
            <AdminInstall />
            <Link className="admin-store-link" href="/" aria-label="View storefront">
              <Store size={15} />
              <span>View storefront</span>
              <ArrowUpRight size={14} />
            </Link>
            <Link className="admin-account-link" href="/account" aria-label="Your account">
              <UserRound size={17} />
            </Link>
          </div>
        </header>
        {children}
        {dockItems.length > 0 && !mobileOpen && (
          <nav className={styles.dock} aria-label="Admin quick navigation">
            {dockItems.map((item) => (
              <Link href={item.href} key={item.href} aria-current={currentItem?.href === item.href ? "page" : undefined}>
                <item.icon size={19} aria-hidden="true" />
                <span>{item.title}</span>
              </Link>
            ))}
          </nav>
        )}
        <Toaster position="bottom-right" richColors closeButton />
      </div>
    </div>
  );
}
