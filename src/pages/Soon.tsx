import { Link } from "react-router";
import { PC, useMedia } from "../lib/useMedia";
import styles from "./NotFound.module.css";

/** Placeholder for screens that arrive in a later phase. */
export default function Soon({ title, note }: { title: string; note: string }) {
  const pc = useMedia(PC);
  return (
    <main className={pc ? `${styles.page} ${styles.soon}` : styles.page}>
      <p className={styles.code}>SIDE QUEST · SOON</p>
      <h1 className={styles.title}>
        {title}
        <span className={styles.accent}>.</span>
      </h1>
      <p className={styles.note}>{note}</p>
      <Link to="/" className={styles.home}>
        back to home
      </Link>
      {pc && (
        // A paper with its words blacked out; the bars slide off. Decoration only.
        <div className={styles.secret} aria-hidden="true">
          <p>more subjects</p>
          <p>more past papers</p>
          <p>same you</p>
        </div>
      )}
    </main>
  );
}
