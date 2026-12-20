import type { ReactNode } from "react";
import { Link } from "react-router";
import { TopLinks } from "../../components/nav/Nav";
import styles from "./You.module.css";

/** The small wordmark that leads home, the main links on a PC, and room for one thing on the right. */
export function PageTop({ children }: { children?: ReactNode }) {
  return (
    <header className={styles.top}>
      <Link to="/" aria-label="déjà q, back to home" className={styles.brand}>
        <span>
          déjà <span>q</span>
        </span>
      </Link>
      <TopLinks className={styles.places} />
      {children}
    </header>
  );
}
