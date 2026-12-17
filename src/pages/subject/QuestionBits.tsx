// Pieces shared by the mock paper and the practice card.

import type { Question } from "@shared/subject";
import { yy } from "../../lib/format";
import styles from "./QuestionBits.module.css";

type SourceProps = {
  years: number[];
  sideQuest: boolean;
  /** The year of the student's own paper it comes from. */
  upload?: number | undefined;
};

/** Where a question comes from. A never-asked topic is always AI-written, so say both. */
export function SourceTag({ years, sideQuest, upload }: SourceProps) {
  const [tone, label] =
    upload !== undefined
      ? [styles.mine, `your upload · ${yy(upload)}`]
      : years.length > 0
      ? [styles.pyq, `PYQ · ${years.map(yy).join(" ")}`]
      : sideQuest
        ? [styles.side, "side quest · never asked · AI-written"]
        : [styles.ai, "AI-written · PYQ style"];
  return <span className={`${styles.source} ${tone}`}>{label}</span>;
}

/** The "see original" crop for questions that need their figure. */
export function Figure({ question }: { question: Question }) {
  if (!question.figureCrop) return null;
  return (
    <figure className={styles.figure}>
      <img src={question.figureCrop} alt="Figure from the original question paper" />
      <figcaption>see original</figcaption>
    </figure>
  );
}

export function KeyPoints({ points }: { points: string[] }) {
  return (
    <>
      <ul className={styles.points}>
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <p className={styles.note}>AI-written key points. Your notes and textbook win.</p>
    </>
  );
}
