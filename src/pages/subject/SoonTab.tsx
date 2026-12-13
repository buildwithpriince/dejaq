import { Disclaimer } from "../../components/Disclaimer";
import { InkStamp } from "../../components/stamp";
import styles from "./Subject.module.css";

const COPY = {
  mock: {
    title: "mock papers are at the printer",
    body: "A full paper in the real pattern, built from past questions and AI-written practice ones, with every unit covered. Dropping in the next update.",
  },
  practice: {
    title: "practice is warming up",
    body: "Rate each question cooked or not cooked, and the ones you miss come back sooner. Dropping in the next update.",
  },
};

export default function SoonTab({ kind }: { kind: "mock" | "practice" }) {
  const c = COPY[kind];
  return (
    <section aria-label={kind === "mock" ? "Mock paper" : "Practice"} className={styles.tabPanel}>
      <div className={styles.soon}>
        <InkStamp shape="double" tone="violet" rotate={-8} className={styles.soonStamp}>
          SOON
        </InkStamp>
        <h2 className={styles.soonTitle}>{c.title}</h2>
        <p className={styles.soonBody}>{c.body}</p>
      </div>
      <Disclaimer className={styles.disclaimer} />
    </section>
  );
}
