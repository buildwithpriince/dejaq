import { useEffect } from "react";
import { countError } from "../lib/count";
import styles from "./NotFound.module.css";

/** Shown instead of a page that didn't load or broke. The way out is a fresh load, not a link. */
export default function LoadFailed() {
  useEffect(() => countError("load-failed"), []);
  return (
    <main className={styles.page}>
      <p className={styles.code}>something went wrong</p>
      <h1 className={`${styles.title} ${styles.failed}`}>
        this page didn't load<span className={styles.accent}>.</span>
      </h1>
      <button type="button" className={styles.home} onClick={() => window.location.reload()}>
        try again
      </button>
    </main>
  );
}
