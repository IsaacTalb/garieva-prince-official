import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Facebook, Instagram, Music2, Send, UserRound } from "lucide-react";
import { LiquidMaterial } from "@/components/ui/liquid-material";
import { managedAvatarVersion } from "@/lib/account/avatar-path";
import type { AppUser } from "@/schemas/user";
import styles from "./account-profile-shell.module.css";

const tabs = [
  { id: "wardrobe", label: "Wardrobe", href: "/account/wardrobe" },
  { id: "orders", label: "Orders", href: "/account/orders" },
  { id: "profile", label: "Edit Profile Info", href: "/account/profile" },
] as const;

function secureUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function AccountProfileShell({ user, active, children }: {
  user: AppUser; active?: (typeof tabs)[number]["id"]; children: ReactNode;
}) {
  const name = user.display_name || user.username || "Your profile";
  const initials = (user.display_name || user.username || "").trim().split(/\s+/u)
    .slice(0, 2).map((part) => Array.from(part)[0]).join("").toLocaleUpperCase();
  const avatar = managedAvatarVersion(user.avatar_url) ? user.avatar_url : secureUrl(user.avatar_url);
  const socials = [
    { label: "Telegram", url: user.show_telegram ? secureUrl(user.telegram_url) : null, Icon: Send },
    { label: "TikTok", url: user.show_tiktok ? secureUrl(user.tiktok_url) : null, Icon: Music2 },
    { label: "Facebook", url: user.show_facebook ? secureUrl(user.facebook_url) : null, Icon: Facebook },
    { label: "Instagram", url: user.show_instagram ? secureUrl(user.instagram_url) : null, Icon: Instagram },
  ].filter((entry) => entry.url !== null);

  return (
    <div className={styles.shell}>
      <header className={styles.identity}>
        <LiquidMaterial radius={28} />
        <div className={styles.avatar}>
          {avatar ? <Image src={avatar} alt="" width={96} height={96} unoptimized referrerPolicy="no-referrer" />
            : initials ? <span aria-hidden="true">{initials}</span> : <UserRound size={31} aria-hidden="true" />}
        </div>
        <div className={styles.identityCopy}>
          <p className={styles.eyebrow}>My account</p>
          <h1>{name}</h1>
          {user.username && <p className={styles.handle}>@{user.username}</p>}
          {socials.length > 0 && <nav className={styles.socials} aria-label="Your selected social links">
            {socials.map(({ label, url, Icon }) => url && <a href={url} key={label} aria-label={label} target="_blank" rel="noopener noreferrer">
              <Icon size={17} aria-hidden="true" />
            </a>)}
          </nav>}
        </div>
      </header>
      <nav className={styles.tabs} aria-label="Account sections">
        <LiquidMaterial radius={20} />
        {tabs.map((tab) => <Link key={tab.id} href={tab.href} aria-current={tab.id === active ? "page" : undefined}>{tab.label}</Link>)}
      </nav>
      {children}
    </div>
  );
}
