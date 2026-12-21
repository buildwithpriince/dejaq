// The questions we weren't sure about, one at a time, and the list of every question that was read.
// For any uploaded paper.

import { useRef, useState, type ReactNode } from "react";
import { openPicks, topicOf, type UploadedPaper, type UploadedQuestion } from "@shared/upload";
import { ChevronLeft, ChevronRight } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { marks, plural } from "../../lib/format";
import { TopicPicker, type Topics } from "./TopicPicker";
import styles from "./UploadResult.module.css";

type OnPick = (q: UploadedQuestion, topic: string) => Promise<void>;
type Props = { paper: UploadedPaper; topics: Topics; onPick: OnPick };

/**
 * The questions that need a topic when the page opens. Nothing when there are none. An answer shows
 * the next question at once and is saved behind it; one that doesn't save comes back.
 * `children` is what to do when all are sorted.
 */
export function OpenPicks({ paper, topics, onPick, children }: Props & { children?: ReactNode }) {
  const [list] = useState(() => openPicks(paper));
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [at, setAt] = useState(0);
  const [problem, setProblem] = useState("");
  const saving = useRef<Promise<void>>(Promise.resolve()); // one after the other, in the order they were tapped
  const latest = useRef<Record<string, string>>({});
  const title = useRef<HTMLHeadingElement>(null);
  if (list.length === 0) return null;

  const q = list[at];
  const left = list.filter((x) => picked[x.id] === undefined).length;
  const go = (to: number) => {
    setAt(to);
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };
  const pick = (question: UploadedQuestion, topic: string) => {
    setProblem("");
    latest.current[question.id] = topic;
    setPicked({ ...latest.current });
    go(at + 1);
    saving.current = saving.current
      .then(() => onPick(question, topic))
      .catch(() => {
        if (latest.current[question.id] !== topic) return; // answered again meanwhile
        delete latest.current[question.id];
        setPicked({ ...latest.current });
        setProblem(`your answer for ${question.qno} didn't save. check your connection and pick it again.`);
        setAt(list.indexOf(question));
      });
  };

  const options = q ? (paper.matches[q.id]?.options ?? []).map((o) => o.topic) : [];
  const now = q && picked[q.id];
  return (
    <section className={styles.picks} aria-labelledby="picks-title">
      <header>
        <h2 id="picks-title" ref={title} tabIndex={-1}>
          {q ? "which topic is this?" : left > 0 ? `${plural(left, "question")} left` : "all sorted."}
        </h2>
        {q && (
          <p>
            question {at + 1} of {list.length}
          </p>
        )}
      </header>
      <progress value={list.length - left} max={list.length} aria-label="Questions sorted" />
      <p role="alert" className={styles.unsaved}>
        {problem}
      </p>

      {q ? (
        <>
          <div className={styles.question} key={q.id}>
            <p>
              <b>{q.qno}</b> {q.text}
            </p>
          </div>
          <p className={styles.ask}>{options.length === 2 ? "is it one of these?" : options.length === 1 ? "is it really this one?" : "what is it about?"}</p>
          <div className={styles.options}>
            {options.map((topic) => (
              <button key={topic} type="button" aria-pressed={now === topic} onClick={() => pick(q, topic)}>
                {topic}
              </button>
            ))}
            <TopicPicker key={q.id} qno={q.qno} value={now && !options.includes(now) ? now : ""} topics={topics} onPick={(t) => pick(q, t)} />
          </div>
        </>
      ) : left > 0 ? (
        <p className={styles.over}>You skipped {left === 1 ? "one" : "some"}. Until you pick, {left === 1 ? "it counts" : "they count"} under our best guess, if we have one.</p>
      ) : (
        <p className={styles.over}>Every question of this paper has its topic now. That was the hard part.</p>
      )}

      <div className={styles.turn}>
        <button type="button" disabled={at === 0} onClick={() => go(at - 1)}>
          <ChevronLeft /> back
        </button>
        {q ? (
          <button type="button" className={cx(now !== undefined && styles.on)} onClick={() => go(at + 1)}>
            {now === undefined ? "skip" : "next"} <ChevronRight />
          </button>
        ) : left > 0 ? (
          <button type="button" className={styles.on} onClick={() => go(list.findIndex((x) => picked[x.id] === undefined))}>
            sort {left === 1 ? "it" : "them"} <ChevronRight />
          </button>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

/** Every question, with its topic. Only the student who added the paper can change one. */
export function AllQuestions({ paper, topics, onPick }: { paper: UploadedPaper; topics: Topics; onPick: ((q: UploadedQuestion, topic: string) => void) | null }) {
  return (
    <details className={styles.all}>
      <summary>every question we read</summary>
      {onPick && <p>Wrong topic? Change it. Your pick always wins.</p>}
      <ol>
        {paper.questions.map((q) => (
          <li key={q.id}>
            <p>
              <b>{q.qno}</b> {q.text} <span>[{marks(q.marks)}]</span>
            </p>
            {onPick ? (
              <TopicPicker qno={q.qno} value={topicOf(paper, q.id) ?? ""} topics={topics} onPick={(t) => onPick(q, t)} />
            ) : (
              <p className={styles.small}>{topicOf(paper, q.id) ?? "no topic yet"}</p>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
