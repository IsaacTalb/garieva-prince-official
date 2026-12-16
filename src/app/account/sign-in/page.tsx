import Link from "next/link";
import { isPasswordStorageReady } from "@/lib/auth/password-accounts";
import { SignInForm } from "@/components/account/sign-in-form";

export const metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const destination = next === "admin" ? "/admin" : next === "checkout" ? "/checkout" : "/account";
  const passwordReady = await isPasswordStorageReady().catch(() => null);
  return (
    <section className="page-content gp-auth-page" aria-label="Garieva Prince account access">
      <div className="gp-auth-card liquid-glass">
        <SignInForm destination={destination} passwordReady={passwordReady} />
        <Link className="text-link" href="/">Return to store</Link>
      </div>
    </section>
  );
}
