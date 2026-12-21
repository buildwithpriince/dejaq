import type { ReactNode } from "react";
import { Link } from "react-router";
import { TopLinks } from "../../components/nav/Nav";
import { Back, type Step } from "../../components/steps/Steps";
import styles from "./You.module.css";

/**
 * The small wordmark that leads home, the main links on a PC, and room for one thing on the right.
 * A page that belongs to another one passes `back`, and the way there comes right under it.
 */
export function PageTop({ children, back }: { children?: ReactNode; back?: Step }) {
  return (
    <>
      <header className={styles.top}>
        <Link to="/" aria-label="déjà q, back to home" className={styles.brand}>
          <span>
            déjà <span>q</span>
          </span>
        </Link>
        <TopLinks className={styles.places} />
        {children}
      </header>
      {back && <Back {...back} className={styles.backTo} />}
    </>
  );
}
