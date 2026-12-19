import { getDatabase } from "@/lib/db/d1/client";
import { AccountProfileShell } from "@/components/account/account-profile-shell";
import styles from "@/components/account/account-profile-shell.module.css";
import { ProfileAvatarForm } from "@/components/account/profile-avatar-form";
import { managedAvatarVersion } from "@/lib/account/avatar-path";
import { PublicProfileSettings } from "@/components/account/public-profile-settings";
import { getPublicProfileConsent } from "@/lib/db/d1/public-profiles";
import { ProfileForm } from "@/components/account/profile-form";
import { requirePageUser } from "@/lib/auth/session";
import type { ProfileInput } from "@/schemas/user";

export const metadata = { title: "Profile settings" };

export default async function AccountProfilePage() {
  const user = await requirePageUser();
  const sharing = await getPublicProfileConsent(user.id, getDatabase());
  const profile: ProfileInput = {
    display_name: user.display_name ?? "",
    username: user.username,
    phone: user.phone,
    bio: user.bio,
    instagram_url: user.instagram_url,
    facebook_url: user.facebook_url,
    tiktok_url: user.tiktok_url,
    telegram_url: user.telegram_url,
    show_profile_publicly: user.show_profile_publicly,
    show_wardrobe_publicly: user.show_wardrobe_publicly,
    show_avatar_publicly: user.show_avatar_publicly,
    show_instagram: user.show_instagram,
    show_facebook: user.show_facebook,
    show_tiktok: user.show_tiktok,
    show_telegram: user.show_telegram,
  };

  return (
    <AccountProfileShell user={user} active="profile">
      <section className={`${styles.body} ${styles.settingsPanel}`} aria-labelledby="profile-settings">
        <h2 id="profile-settings">Edit profile info</h2>
        <p>Manage your personal details and what others can see.</p>
        {user.email && <p>Account email: {user.email}</p>}
        <ProfileAvatarForm key={user.id} initialAvatar={user.avatar_url} />
        <PublicProfileSettings key={JSON.stringify(sharing)} sharing={sharing} />
        <ProfileForm initialProfile={profile} privateAvatar={Boolean(managedAvatarVersion(user.avatar_url))} />
      </section>
      <form action="/api/auth/logout" method="post" className={styles.utility}>
        <button type="submit" className="outline-button">Sign out</button>
      </form>
    </AccountProfileShell>
  );
}
