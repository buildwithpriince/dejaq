// /judge/upload: what happens to a paper, played with one we already have. No file is sent and no AI is
// asked, and the page says so. The real thing is /upload and, for own subjects, /s/:code/add.

import { useEffect, useState } from "react";
import { Link } from "react-router";
import { EXAMPLE_CODE } from "@shared/catalog";
import { Disclaimer } from "../../components/Disclaimer";
import { cx } from "../../components/stamp/style";
import { marks, plural } from "../../lib/format";
import { useSubject } from "../../lib/subjects";
import { Scan } from "../upload/Scan";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./Judge.module.css";

const READING_MS = 2200;
const EACH_MS = 320;
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function JudgeUpload() {
  const subject = useSubject(EXAMPLE_CODE);
  const data = subject.state === "ready" ? subject.data.subject : null;
  const paper = data?.papers[0];
  const questions = data && paper ? data.questions.filter((q) => q.paperId === paper.paperId) : [];
  const total = questions.length;

  const [shown, setShown] = useState(0); // 0 = still reading, then one more question at a time
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (total === 0) return;
    if (still()) return setShown(total);
    setShown(0);
    let n = 0;
    let timer = window.setTimeout(function step() {
      const now = ++n;
      setShown((s) => Math.max(s, now)); // "skip to the end" may be ahead already
      if (now < total) timer = window.setTimeout(step, EACH_MS);
    }, READING_MS);
    return () => window.clearTimeout(timer);
  }, [total, run]);

  const failed = subject.state === "error";
  const done = total > 0 && shown === total;
  return (
    <main className={you.page}>
      <PageTop back={{ to: "/judge", label: "the tour" }} />
      <h1 className={cx(you.title, styles.title)}>
        {done ? "sorted" : "reading it"}
        <span>.</span>
      </h1>
      <p className={you.lead}>
        This is a replay with our {paper?.year ?? "oldest"} Data Structures paper: nothing is uploaded and no AI is asked. A real paper takes a minute or two.
      </p>
      <p role="status" className={styles.count}>
        {failed
          ? "the paper didn't load. check your connection."
          : done
            ? `${plural(total, "question")} found, ${paper!.maxMarks} marks to earn, every question has its topic.`
            : "finding the questions, their marks and their topics…"}
      </p>

      {!done && !failed && (
        <div className={styles.reading}>
          <Scan />
          <button type="button" className={you.quiet} aria-disabled={total === 0} onClick={() => setShown(total)}>
            skip to the end
          </button>
        </div>
      )}

      {shown > 0 && (
        <ol className={styles.found} aria-label="questions found">
          {questions.slice(0, shown).map((q) => (
            <li key={q.id}>
              <p>
                <b>{q.qno}</b> {q.text}
              </p>
              <p className={styles.tags}>
                <span>{q.topic}</span>
                <span>{marks(q.marks)} marks</span>
              </p>
            </li>
          ))}
        </ol>
      )}

      {done && (
        <>
          <p className={styles.after}>
            Next, the student sees this paper on their radar beside the others, and can correct any topic. Papers in their own subjects are shared with their course unless they keep them private.
          </p>
          <div className={styles.ways}>
            <Link to={`/s/${EXAMPLE_CODE}`} className={you.primary}>
              see it on the radar
            </Link>
            <button type="button" className={you.quiet} onClick={() => setRun((r) => r + 1)}>
              play it again
            </button>
          </div>
        </>
      )}
      <Disclaimer className={you.disclaimer} />
    </main>
  );
}
