"use client";

import { Download, X } from "lucide-react";
import { useId, useRef, useSyncExternalStore } from "react";
import styles from "./admin-workspace.module.css";

const displayMode = "(display-mode: standalone)";

function subscribe(callback: () => void) {
  const media = window.matchMedia(displayMode);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function isStandalone() {
  return window.matchMedia(displayMode).matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function AdminInstall() {
  const standalone = useSyncExternalStore(subscribe, isStandalone, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useId();

  if (standalone) return null;

  return <>
    <button ref={trigger} type="button" className={styles.installButton}
      title="Install GP Admin" aria-label="Install GP Admin" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      <Download size={18} aria-hidden="true" />
    </button>
    <dialog ref={dialog} className={styles.installDialog} aria-labelledby={title}
      onClose={() => trigger.current?.focus()}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.installContent}>
        <div className={styles.installHeading}>
          <h2 id={title}>Install GP Admin</h2>
          <button type="button" className={styles.installButton} aria-label="Close install instructions"
            onClick={() => dialog.current?.close()} autoFocus><X size={19} aria-hidden="true" /></button>
        </div>
        <p>Add the staff workspace to your home screen for quick access to orders and inventory.</p>
        <dl>
          <div><dt>iPhone · Safari</dt><dd>Open the Share menu, tap <strong>Add to Home Screen</strong>, turn on <strong>Open as Web App</strong> if shown, then tap Add.</dd></div>
          <div><dt>Android · Chrome</dt><dd>Open the browser menu, choose <strong>Add to Home screen</strong> or <strong>Install app</strong>, then confirm.</dd></div>
        </dl>
        <p>Internet and a staff sign-in are still required.</p>
      </div>
    </dialog>
  </>;
}
