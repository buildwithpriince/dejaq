import { Link } from "react-router";
import styles from "./NotFound.module.css";

/** Placeholder for screens that arrive in a later phase. */
export default function Soon({ title, note }: { title: string; note: string }) {
  return (
    <main className={styles.page}>
      <p className={styles.code}>SIDE QUEST · SOON</p>
      <h1 className={styles.title}>
        {title}
        <span className={styles.accent}>.</span>
      </h1>
      <p>{note}</p>
      <Link to="/" className={styles.home}>
        back to home
      </Link>
    </main>
  );
}
