"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, PASSWORD_SETUP_REQUIRED } from "@/lib/auth/password-policy";

type Mode = "sign_in" | "sign_up" | "reset" | "email_code" | "email_signup";

export function SignInForm({ destination, passwordReady }: {
  destination: "/admin" | "/account" | "/checkout";
  passwordReady: boolean | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(passwordReady === false ? "email_code" : "sign_in");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [passwordUnavailable, setPasswordUnavailable] = useState(passwordReady === false);
  const isSignup = mode === "sign_up";
  const isEmailSignup = mode === "email_signup";

  function switchMode(next: Mode) {
    setMode(next);
    setPassword("");
    setCode("");
    setCodeSent(false);
    setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      let endpoint = "/api/auth/password";
      let payload: Record<string, string> = { action: mode, email, password };
      const requestingCode = mode !== "sign_in" && !codeSent;
      if (requestingCode) {
        endpoint = isSignup || isEmailSignup ? "/api/auth/signup" : "/api/auth/signin";
        payload = isSignup || mode === "reset" ? { email, method: "password" } : { email };
      } else if (mode === "email_code" || isEmailSignup) {
        endpoint = "/api/auth/verify";
        payload = { email, code, purpose: isEmailSignup ? "sign_up" : "sign_in" };
      } else if (isSignup || mode === "reset") {
        payload.code = code;
        if (isSignup) {
          payload.name = name;
          payload.phone = phone;
        }
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.code === PASSWORD_SETUP_REQUIRED) setPasswordUnavailable(true);
        setMessage(result.error ?? "Please try again.");
        return;
      }
      if (requestingCode) {
        setCodeSent(true);
      } else if (mode === "reset") {
        switchMode("sign_in");
        setMessage("Password updated. Sign in with your new password.");
      } else {
        setPassword("");
        router.replace(destination);
        router.refresh();
      }
    } catch {
      setMessage("Account access is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const heading = isSignup || isEmailSignup ? "Create your account" : mode === "reset"
    ? "Reset your password" : mode === "email_code" ? "Sign in by email" : "Sign in";
  const showPassword = mode === "sign_in" || (isSignup && !codeSent) || (mode === "reset" && codeSent);
  const button = mode === "sign_in" ? "Sign in" : !codeSent ? "Send verification code" :
    mode === "reset" ? "Set new password" : isSignup || isEmailSignup ? "Verify and create account" : "Verify and sign in";

  return (
    <div className="sign-in-form">
      <div className="gp-auth-brand" aria-label="Garieva Prince">GP</div>
      <h1>{heading}</h1>
      <div className="gp-auth-modes" aria-label="Account options">
        <button type="button" aria-pressed={mode === "sign_in" || mode === "email_code"} onClick={() => switchMode(passwordUnavailable ? "email_code" : "sign_in")} disabled={busy}>Sign in</button>
        <button type="button" aria-pressed={isSignup || isEmailSignup} onClick={() => switchMode(passwordUnavailable ? "email_signup" : "sign_up")} disabled={busy}>Sign up</button>
      </div>
      {passwordUnavailable && (mode === "email_code" || isEmailSignup) && (
        <p className="form-hint">Password sign-in and reset are unavailable on this site right now. You can continue with an email code.</p>
      )}
      <form onSubmit={submit}>
        {isSignup && !codeSent && (
          <label>
            Name
            <input autoComplete="name" required maxLength={100} value={name} onChange={(e) => setName(e.currentTarget.value)} />
          </label>
        )}
        {codeSent ? <p>Enter the code sent to <strong>{email}</strong>.</p> : (
          <label>
            Email
            <input autoComplete="email" type="email" required maxLength={255} value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          </label>
        )}
        {isSignup && !codeSent && (
          <label>
            Phone (optional)
            <input autoComplete="tel" type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.currentTarget.value)} />
          </label>
        )}
        {codeSent && (
          <label>
            Verification code
            <input autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required maxLength={6} value={code} onChange={(e) => setCode(e.currentTarget.value)} />
          </label>
        )}
        {showPassword && (
          <label>
            {mode === "reset" ? "New password" : "Password"}
            <input type="password" autoComplete={mode === "sign_in" ? "current-password" : "new-password"} required minLength={mode === "sign_in" ? undefined : MIN_PASSWORD_LENGTH} maxLength={MAX_PASSWORD_LENGTH} value={password} onChange={(e) => setPassword(e.currentTarget.value)} />
            {mode !== "sign_in" && <small>Use at least {MIN_PASSWORD_LENGTH} characters.</small>}
          </label>
        )}
        <button type="submit" className="primary-link" disabled={busy}>{busy ? "Please wait…" : button}</button>
        {codeSent && (
          <button type="button" className="outline-button" disabled={busy} onClick={() => {
            setCodeSent(false);
            setCode("");
            setMessage("");
          }}>Back to email</button>
        )}
      </form>
      {mode === "sign_in" && (
        <div className="gp-auth-alternatives">
          <button type="button" disabled={busy} onClick={() => switchMode("reset")}>Forgot password?</button>
          <button type="button" disabled={busy} onClick={() => switchMode("email_code")}>Use an email code</button>
        </div>
      )}
      {passwordUnavailable && (isSignup || mode === "reset") && (
        <div className="gp-auth-alternatives">
          <button type="button" disabled={busy} onClick={() => switchMode(isSignup ? "email_signup" : "email_code")}>
            {isSignup ? "Sign up with an email code" : "Sign in with an email code"}
          </button>
        </div>
      )}
      <p className="form-message" role="status">{message}</p>
    </div>
  );
}
