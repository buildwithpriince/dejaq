import { Link } from "react-router";
import styles from "./NotFound.module.css";

export default function NotFound() {
  return (
    <main className={styles.page}>
      <p className={styles.code}>404 · PAGE NOT FOUND</p>
      <h1 className={styles.title}>
        this page is a side quest<span className={styles.accent}>.</span>
      </h1>
      <Link to="/" className={styles.home}>
        back to home
      </Link>
    </main>
  );
}
