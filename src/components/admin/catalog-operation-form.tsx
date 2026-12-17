"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import styles from "./catalog-forms.module.css";
import { useRouter } from "next/navigation";
import { catalogHandleBase } from "@/lib/admin/catalog-handle";
import { useState, type FormEvent } from "react";

type Props = { action: "create_category" } | { action: "product_stock" | "variant_stock"; id: string; stock: number };

export function CatalogOperationForm(props: Props) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [name, setName] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = props.action === "create_category"
      ? { action: props.action, name: form.get("name") }
      : { action: props.action, id: props.id, expectedStock: props.stock, stock: Number(form.get("stock")) };
    const element = event.currentTarget;
    setMessage("");
    setMessageIsError(false);
    setPending(true);
    try {
      const response = await fetch("/api/admin/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await reportAdminResult(response, "Could not save.");
      setMessage(result.message);
      setMessageIsError(!result.success);
      if (!result.success) {
        if (props.action !== "create_category" && response.status === 409) setStale(true);
        return;
      }
      if (props.action === "create_category") { element.reset(); setName(""); }
      router.refresh();
    } catch {
      setMessage(notifyAdminError("Could not save. Please try again."));
      setMessageIsError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={`admin-operation-form ${props.action === "create_category" ? styles.panel : styles.compact}`} onSubmit={save} aria-busy={pending}>
      {props.action === "create_category" ? (
        <>
          <header><h2>Create category</h2><p>Enter a display name. A stable URL handle is generated automatically.</p></header>
          <fieldset className={styles.group}><legend>Category details</legend><div className={styles.grid}>
            <label>Category name<input name="name" required maxLength={100} value={name} onChange={(event) => setName(event.currentTarget.value)} /></label>
            <p><strong>URL handle</strong> <code>{name.trim() ? catalogHandleBase(name) : "Enter a name"}</code><small>A number is added if this handle is already in use.</small></p>
          </div></fieldset>
        </>
      ) : (
        <label>Stock quantity <input key={props.stock} name="stock" type="number" inputMode="numeric" required min={0} max={1000000} defaultValue={props.stock} /></label>
      )}
      <button className={props.action === "create_category" ? "primary-link" : "outline-button"} disabled={pending || stale} type="submit">
        {pending ? "Saving…" : props.action === "create_category" ? "Create category" : "Update stock"}
      </button>
      {stale && <button type="button" className="outline-button" onClick={() => window.location.reload()}>Reload quantities</button>}
      {message && <p role={messageIsError ? "alert" : "status"} aria-live="polite" className="form-message">{message}</p>}
    </form>
  );
}
