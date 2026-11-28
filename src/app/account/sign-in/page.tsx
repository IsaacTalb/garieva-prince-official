import Link from "next/link";
import { SignInForm } from "@/components/account/sign-in-form";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <section className="page-content gp-auth-page" aria-label="Garieva Prince account access">
      <div className="gp-auth-card liquid-glass">
        <SignInForm />
        <Link className="text-link" href="/">Return to store</Link>
      </div>
    </section>
  );
}
