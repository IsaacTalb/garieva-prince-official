"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Toaster } from "sonner";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import {
  Activity,
  ArrowUpRight,
  Bell,
  Image,
  Boxes,
  CreditCard,
  Layers,
  LayoutDashboard,
  Menu,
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
import { useEffect, useMemo, useState, type ReactNode } from "react";

const groups = [
  {
    title: "Workspace",
    items: [{ title: "Overview", href: "/admin", icon: LayoutDashboard }],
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
    ],
  },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Handle window resize for responsive sidebar
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setIsCollapsed(true);
      } else {
        setIsCollapsed(false);
      }
    };

    // Initial check
    handleResize();

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const filteredGroups = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => item.title.toLocaleLowerCase().includes(term)),
      }))
      .filter((group) => group.items.length > 0);
  }, [search]);
  const currentItem = groups.flatMap((group) => group.items).find((item) =>
    item.href === "/admin"
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  const nav = (mobile = false) => (
    <nav aria-label={mobile ? "Mobile administration" : "Administration"}>
      {filteredGroups.map((group) => (
        <div className="admin-nav-group" key={group.title}>
          <p className="admin-nav-label">{group.title}</p>
          {group.items.map((item) => (
            <Link
              href={item.href}
              key={item.href}
              aria-current={currentItem?.href === item.href ? "page" : undefined}
              onClick={mobile ? (event) => event.currentTarget.closest("details")?.removeAttribute("open") : undefined}
            >
              <item.icon size={17} strokeWidth={1.8} />
              <span>{item.title}</span>
            </Link>
          ))}
        </div>
      ))}
      {filteredGroups.length === 0 && <p className="admin-nav-empty">No matching sections.</p>}
    </nav>
  );

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${isCollapsed ? 'collapsed' : ''} ${glassHostClass}`} data-gp-glass="panel" aria-label="Admin workspace">
        <LiquidMaterial radius={0} viewport="desktop" />
        <Link className="admin-sidebar-brand" href="/admin">
          <span className="admin-brand-mark">GP</span>
          <span className="admin-brand-copy"><strong>GARIEVA PRINCE</strong><small>CONTROL ROOM</small></span>
        </Link>
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="admin-sidebar-collapse-btn"
        >
          {isCollapsed ? '<' : '>'}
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
      <div className="admin-main">
        <header className="admin-topbar">
          <details className="admin-mobile-nav" onToggle={(event) => setMobileOpen(event.currentTarget.open)}>
            <summary aria-label="Open administration menu"><Menu size={19} /></summary>
            <div className={`admin-mobile-panel ${glassHostClass}`} data-gp-glass="panel">
              <LiquidMaterial show={mobileOpen} radius={18} />
              <Link className="admin-mobile-brand" href="/admin">GP <span>Admin</span></Link>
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
            <Link href="/admin">Workspace</Link>
            {currentItem && currentItem.href !== "/admin" && (
              <>
                <span aria-hidden="true">/</span>
                <span aria-current="page">{currentItem.title}</span>
              </>
            )}
          </div>
          <div className="admin-topbar-actions">
            <Link className="admin-store-link" href="/">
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
        <Toaster position="bottom-right" richColors closeButton />
      </div>
    </div>
  );
}
