"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Toaster, toast } from "sonner";
import { fulfillmentQueues, queueKey, stockQueues } from "@/lib/admin/workspace-queues";
import { AdminInstall } from "./admin-install";
import styles from "./admin-workspace.module.css";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import {
  Activity,
  CircleAlert,
  LogOut,
  PackageX,
  Truck,
  ArrowUpRight,
  Bell,
  ChevronDown,
  Image,
  Boxes,
  CreditCard,
  Layers,
  LayoutDashboard,
  Menu,
  X,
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
      { title: "Products", href: "/admin/products", icon: Package },
      { title: "Orders", href: "/admin/orders", icon: ShoppingBag },
      { title: "Payments", href: "/admin/payments", icon: CreditCard },
      { title: "Stock room", href: "/admin/stock-room", icon: Boxes },
      { title: "Fulfillment", href: "/admin/fulfillment", icon: Truck },
      { title: "Sales reports", href: "/admin/reports", icon: Activity },
    ],
  },
  {
    title: "Catalog",
    items: [
      { title: "Inventory", href: "/admin/inventory", icon: Boxes },
      { title: "Categories", href: "/admin/categories", icon: Tag },
      { title: "Collections", href: "/admin/collections", icon: Layers },
      { title: "New Drops", href: "/admin/drops", icon: ShoppingBag },
    ],
  },
  {
    title: "Customers & accounts",
    items: [
      { title: "Restock", href: "/admin/restock", icon: Bell },
      { title: "Customers", href: "/admin/customers", icon: Users },
      { title: "Users", href: "/admin/users", icon: UserRound },
      { title: "Transfers", href: "/admin/transfers", icon: Layers },
    ],
  },
  {
    title: "Store & team",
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

const primaryRoutes = ["/admin", "/admin/orders", "/admin/products", "/admin/payments", "/admin/stock-room", "/admin/fulfillment"];
const primaryLabels: Record<string, string> = { "/admin": "Home", "/admin/stock-room": "Stock" };

function QueueDock({ stock }: { stock: boolean }) {
  const params = useSearchParams();
  const queues = stock ? stockQueues : fulfillmentQueues;
  const icons = stock ? [Boxes, CircleAlert, PackageX] : [Package, Truck, ShoppingBag];
  const selected = queueKey(queues, params.get("queue"));
  const path = stock ? "/admin/stock-room" : "/admin/fulfillment";
  return queues.map(({ key, title }, index) => {
    const Icon = icons[index];
    return <Link href={`${path}?${new URLSearchParams({ q: params.get("q") ?? "", queue: key })}`} key={key} aria-current={selected === key ? "page" : undefined}>
      <Icon size={19} aria-hidden="true" /><span>{title}</span>
    </Link>;
  });
}

function ConnectionStatus() {
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    function disconnected() { setOffline(true); }
    function connected() {
      setOffline(false);
      toast.info("Back online. Check your last change before trying it again.");
    }
    if (!navigator.onLine) disconnected();
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
    };
  }, []);

  async function retry() {
    setChecking(true);
    try {
      // Only probe the public manifest. Never replay an interrupted form.
      const response = await fetch("/admin/manifest.webmanifest", {
        credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(6000),
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("manifest+json")) throw new Error();
      setOffline(false);
      toast.info("Connected. Check your last change before trying it again.");
    } catch {
      toast.error("Still offline. Check your connection and retry.");
    } finally {
      setChecking(false);
    }
  }

  return offline ? <aside className={styles.offline} role="status">
    <span><strong>Offline.</strong> Changes aren’t queued. Reconnect and check your last save.</span>
    <button type="button" disabled={checking} onClick={retry}>{checking ? "Checking…" : "Retry"}</button>
  </aside> : null;
}

export function AdminShell({ children, allowedHrefs, canManageStaff = false }: {
  children: ReactNode;
  allowedHrefs?: readonly string[];
  canManageStaff?: boolean;
}) {
  const pathname = usePathname();
  const [search, setSearch] = useState("");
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
  const filteredGroups = visibleGroups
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
  const primaryItems = primaryRoutes
    .flatMap((href) => items.filter((item) => item.href === href))
    .filter((item) => !allowedHrefs || item.href !== "/admin");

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
  const nav = () => (
    <nav aria-label="All administration sections">
      {filteredGroups.map((group) => {
        const links = group.items.map((item) => (
          <Link
            href={item.href}
            key={item.href}
            aria-label={item.title}
            aria-current={currentItem?.href === item.href ? "page" : undefined}
            onClick={() => {
              setSearch("");
              mobileMenu.current?.removeAttribute("open");
            }}
          >
            <item.icon size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>{item.title}</span>
          </Link>
        ));
        if (group.title === "Workspace" || term) {
          return <div className="admin-nav-group" key={group.title}>{links}</div>;
        }
        const selected = group.items.some((item) => item.href === currentItem?.href);
        return (
          <details key={group.title + pathname} className={styles.navSection} open={selected}>
            <summary>{group.title}<ChevronDown size={15} aria-hidden="true" /></summary>
            <div className="admin-nav-group">{links}</div>
          </details>
        );
      })}
      <form action="/api/auth/logout" method="post" className={styles.signOut}>
        <button type="submit" aria-label="Sign out"><LogOut size={17} aria-hidden="true" />Sign out</button>
      </form>
      {filteredGroups.length === 0 && <p className="admin-nav-empty">No matching sections.</p>}
    </nav>
  );

  return (
    <div className={`admin-shell ${styles.shell}`} data-admin-menu-open={mobileOpen}>
      <div className={`admin-main ${styles.main}`} data-staff-dock={!!allowedHrefs} data-queue-dock={!!allowedHrefs}>
        <header className={`admin-topbar ${styles.topbar}`}>
          <Link className={styles.workbenchBrand} href="/admin" aria-label="Garieva Prince admin">
            <span className="admin-brand-mark" aria-hidden="true">GP</span>
            <strong>Garieva Prince <small>Operations</small></strong>
          </Link>
          <div className="admin-topbar-actions">
            <AdminInstall />
            <Link className="admin-store-link" href="/" aria-label="View storefront">
              <Store size={16} aria-hidden="true" /><span>Storefront</span><ArrowUpRight size={14} aria-hidden="true" />
            </Link>
            <Link className="admin-account-link" href="/account" aria-label="Your account">
              <UserRound size={17} aria-hidden="true" />
            </Link>
            <details ref={mobileMenu} className={`admin-mobile-nav ${styles.toolsMenu}`} onToggle={(event) => setMobileOpen(event.currentTarget.open)}>
              <summary aria-label={mobileOpen ? "Close all sections" : "All sections"}>
                {mobileOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
              </summary>
              <div className={`admin-mobile-panel ${glassHostClass}`} data-gp-glass="panel">
                <LiquidMaterial show={mobileOpen} radius={18} />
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
              </div>
            </details>
          </div>
        </header>
        <nav className={styles.sectionTabs} aria-label="Primary admin sections">
          {primaryItems.map((item) => (
            <Link key={item.href} href={item.href} aria-current={currentItem?.href === item.href ? "page" : undefined}>
              <item.icon size={17} aria-hidden="true" /><span>{primaryLabels[item.href] ?? item.title}</span>
            </Link>
          ))}
        </nav>
        <ConnectionStatus />
        {children}
        {allowedHrefs && !mobileOpen && (
          <nav className={styles.dock} aria-label="Work queues">
            <QueueDock stock={allowedHrefs.includes("/admin/stock-room")} />
          </nav>
        )}
        <Toaster position="bottom-right" richColors closeButton />
      </div>
    </div>
  );
}
