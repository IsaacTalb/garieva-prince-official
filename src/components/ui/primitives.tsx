import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, ReactNode } from "react";
import styles from "./liquid-material.module.css";
const cx = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");
export function Button({ className, type = "button", variant = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) { return <button {...props} type={type} className={cx("ds-button", `ds-button--${variant}`, variant === "secondary" ? styles.secondaryControl : undefined, className)} />; }
export function IconButton({ label, className, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & { label: string }) { return <Button {...props} aria-label={label} className={cx("ds-icon-button", className)} />; }
export function GlassSurface({ material = "regular", className, ...props }: HTMLAttributes<HTMLDivElement> & { material?: "regular" | "clear" | "opaque" }) { return <div {...props} className={cx("ds-glass", `ds-glass--${material}`, className)} />; }
export function GlassToolbar({ label, ...props }: HTMLAttributes<HTMLDivElement> & { label: string }) { return <GlassSurface {...props} role="group" aria-label={label} />; }
export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={cx("ds-field", className)} />; }
export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) { return <textarea {...props} className={cx("ds-field", className)} />; }
export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) { return <select {...props} className={cx("ds-field", className)} />; }
export function SearchField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) { return <label className="ds-label">{label}<TextInput {...props} type="search" /></label>; }
export function Checkbox({ label, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string }) { return <label className="ds-choice"><input {...props} type="checkbox" />{label}</label>; }
export function Switch(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role"> & { label: string }) { return <Checkbox {...props} role="switch" />; }
export function StatusBadge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "success" | "warning" | "danger" }) { return <span className={`ds-badge ds-badge--${tone}`}>{children}</span>; }
export function Skeleton({ label = "Loading" }: { label?: string }) { return <div role="status" aria-label={label} className="ds-skeleton" />; }
export function Breadcrumb({ children }: { children: ReactNode }) { return <nav aria-label="Breadcrumb"><ol className="ds-breadcrumb">{children}</ol></nav>; }
export function DataTable({ caption, children }: { caption: string; children: ReactNode }) { return <div className="ds-table-scroll" role="region" aria-label={caption} tabIndex={0}><table className="ds-table"><caption>{caption}</caption>{children}</table></div>; }
export { EmptyState } from "../shared/empty-state";
