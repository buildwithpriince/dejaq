import { Link } from "react-router";
import { PC, useMedia } from "../lib/useMedia";
import styles from "./NotFound.module.css";

export default function NotFound() {
  const pc = useMedia(PC);
  return (
    <main className={pc ? `${styles.page} ${styles.lost}` : styles.page}>
      <p className={styles.code}>404 · PAGE NOT FOUND</p>
      {pc && (
        <div className={styles.four} aria-hidden="true">
          <span>4</span>
          <span className={styles.ball}>
            <i>q</i>
          </span>
          <span>4</span>
        </div>
      )}
      <h1 className={styles.title}>
        this page is a side quest<span className={styles.accent}>.</span>
      </h1>
      <Link to="/" className={styles.home}>
        back to home
      </Link>
    </main>
  );
}
