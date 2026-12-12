import { APP_NAME } from "@shared/brand";
import styles from "./Home.module.css";

export default function Home() {
  return (
    <main className={styles.page}>
      <h1 className={styles.wordmark} aria-label={APP_NAME}>
        <span aria-hidden="true">
          déjà<span className={styles.q}> q</span>
        </span>
      </h1>
    </main>
  );
}
