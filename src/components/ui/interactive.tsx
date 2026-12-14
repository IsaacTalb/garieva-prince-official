"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button, IconButton } from "./primitives";
import { LiquidMaterial, glassHostClass } from "./liquid-material";
export function Dialog({ open, onClose, title, children, placement = "dialog" }: { open: boolean; onClose: () => void; title: string; children: ReactNode; placement?: "dialog" | "sheet" | "drawer" }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId();
  useEffect(() => { const dialog = ref.current!; if (!open) return; const trigger = document.activeElement as HTMLElement | null; dialog.showModal(); return () => { dialog.close(); trigger?.focus(); }; }, [open]);
  return <dialog ref={ref} className={`ds-dialog ds-${placement} ${glassHostClass}`} data-gp-glass="panel" aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose(); }}><LiquidMaterial show={open} radius={20} /><div className="dialog-top"><h2 id={id}>{title}</h2><IconButton label="Close" onClick={onClose}><X aria-hidden="true" size={20} /></IconButton></div>{children}</dialog>;
}
export function Sheet(props: Omit<Parameters<typeof Dialog>[0], "placement">) { return <Dialog {...props} placement="sheet" />; }
export function Drawer(props: Omit<Parameters<typeof Dialog>[0], "placement">) { return <Dialog {...props} placement="drawer" />; }
export function ConfirmDialog({ onConfirm, pending = false, children, ...props }: Parameters<typeof Dialog>[0] & { onConfirm: () => void; pending?: boolean }) { return <Dialog {...props}>{children}<div className="form-actions"><Button variant="secondary" onClick={props.onClose}>Cancel</Button><Button variant="danger" disabled={pending} onClick={onConfirm}>{pending ? "Working…" : "Confirm"}</Button></div></Dialog>; }
export function Toast({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) { return <div className="ds-toast"><div role="status" aria-atomic="true">{children}</div><IconButton label="Dismiss notification" onClick={onDismiss}><X aria-hidden="true" size={20} /></IconButton></div>; }
type Option = { value: string; label: string; disabled?: boolean };
export function SegmentedControl({ label, name, options, value, onChange }: { label: string; name: string; options: Option[]; value: string; onChange: (value: string) => void }) { return <fieldset className="ds-segments"><legend>{label}</legend>{options.map(option => <label className="ds-choice" key={option.value}><input type="radio" name={name} checked={value === option.value} disabled={option.disabled} onChange={() => onChange(option.value)} />{option.label}</label>)}</fieldset>; }
export const SizeSelector = SegmentedControl;
export function ColorSwatch({ label, color, selected, ...props }: { label: string; color: string; selected: boolean } & Omit<Parameters<typeof Button>[0], "aria-pressed">) { return <Button {...props} variant="secondary" aria-pressed={selected}><span className="ds-swatch" style={{ backgroundColor: /^#[0-9a-f]{6}$/i.test(color) ? color : undefined }} aria-hidden="true" />{label}</Button>; }
export function Tabs({ label, tabs, value, onChange }: { label: string; tabs: { id: string; label: string; content: ReactNode }[]; value: string; onChange: (id: string) => void }) {
 const prefix = useId();
 return <div><div role="tablist" aria-label={label}>{tabs.map((tab, index) => <button key={tab.id} id={`${prefix}-${tab.id}`} role="tab" type="button" aria-selected={value === tab.id} aria-controls={`${prefix}-panel-${tab.id}`} tabIndex={value === tab.id ? 0 : -1} className="ds-button ds-button--secondary" onClick={() => onChange(tab.id)} onKeyDown={event => { const target = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1; if (target >= 0) { event.preventDefault(); onChange(tabs[target].id); document.getElementById(`${prefix}-${tabs[target].id}`)?.focus(); } }}>{tab.label}</button>)}</div>{tabs.map(tab => <div key={tab.id} id={`${prefix}-panel-${tab.id}`} role="tabpanel" aria-labelledby={`${prefix}-${tab.id}`} tabIndex={0} hidden={value !== tab.id}>{tab.content}</div>)}</div>;
}
