"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import styles from "./catalog-forms.module.css";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type Props = { action: "create_category" } | { action: "product_stock" | "variant_stock"; id: string; stock: number };

export function CatalogOperationForm(props: Props) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [pending, setPending] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = props.action === "create_category"
      ? { action: props.action, name: form.get("name"), slug: form.get("slug") }
      : { action: props.action, id: props.id, stock: Number(form.get("stock")) };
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
      if (!result.success) return;
      if (props.action === "create_category") element.reset();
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
          <header><h2>Create category</h2><p>Give this storefront category a display name and a stable URL handle.</p></header>
          <fieldset className={styles.group}><legend>Category details</legend><div className={styles.grid}>
            <label>Category name<input name="name" required maxLength={100} /></label>
            <label>URL handle<input name="slug" required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" /><small>Lowercase letters, numbers and hyphens only.</small></label>
          </div></fieldset>
        </>
      ) : (
        <label>Stock quantity <input key={props.stock} name="stock" type="number" required min={0} max={1000000} defaultValue={props.stock} /></label>
      )}
      <button className={props.action === "create_category" ? "primary-link" : "outline-button"} disabled={pending} type="submit">
        {pending ? "Saving…" : props.action === "create_category" ? "Create category" : "Update stock"}
      </button>
      {message && <p role={messageIsError ? "alert" : "status"} aria-live="polite" className="form-message">{message}</p>}
    </form>
  );
}
