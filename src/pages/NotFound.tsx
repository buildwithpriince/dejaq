import { Link } from "react-router";
import styles from "./NotFound.module.css";

export default function NotFound() {
  return (
    <main className={styles.page}>
      <p className={styles.code}>404 · page not found</p>
      <div className={styles.four} aria-hidden="true">
        <span>4</span>
        <span className={styles.ball}>
          <i>q</i>
        </span>
        <span>4</span>
      </div>
      <h1 className={styles.title}>
        this page is a side quest<span className={styles.accent}>.</span>
      </h1>
      <Link to="/" className={styles.home}>
        back to home
      </Link>
    </main>
  );
}
