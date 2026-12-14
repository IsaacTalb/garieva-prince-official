import type { ReactNode } from "react";
import styles from "./storefront.module.css";

export default function StoreLayout({ children }: { children: ReactNode }) {
  return <div className={styles.storefront}>{children}</div>;
}
