import type { ReactNode } from "react";
import styles from "../(store)/storefront.module.css";

export default function OwnershipLayout({ children }: { children: ReactNode }) {
  return <div className={styles.storefront}>{children}</div>;
}
