import Link from "next/link";
import { SignInForm } from "@/components/account/sign-in-form";

export const metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: { searchParams: Promise<{ next?: string | string[] }> }) {
  const destination = (await searchParams).next === "admin" ? "/admin" : "/account";
  return (
    <section className="page-content gp-auth-page" aria-label="Garieva Prince account access">
      <div className="gp-auth-card liquid-glass">
        <SignInForm destination={destination} />
        <Link className="text-link" href="/">Return to store</Link>
      </div>
    </section>
  );
}
