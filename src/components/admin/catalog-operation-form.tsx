"use client";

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
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error : "Could not save.";
        setMessage(error);
        setMessageIsError(true);
        return;
      }
      if (props.action === "create_category") element.reset();
      setMessage("Saved.");
      router.refresh();
    } catch {
      setMessage("Could not save. Please try again.");
      setMessageIsError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="admin-operation-form" onSubmit={save}>
      {props.action === "create_category" ? (
        <>
          <label>Category name <input name="name" required maxLength={100} /></label>
          <label>Slug <input name="slug" required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
        </>
      ) : (
        <label>Quantity <input key={props.stock} name="stock" type="number" required min={0} max={1000000} defaultValue={props.stock} /></label>
      )}
      <button className={props.action === "create_category" ? "primary-link" : "outline-button"} disabled={pending} type="submit">
        {props.action === "create_category" ? "Add category" : "Update stock"}
      </button>
      {message && <p role={messageIsError ? "alert" : "status"} aria-live="polite" className="form-message">{message}</p>}
    </form>
  );
}
