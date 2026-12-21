// "not sure: X or Y?" and the list of every question that was read, for any uploaded paper.

import type { SubjectFile } from "@shared/subject";
import { openPicks, topicOf, type UploadedPaper, type UploadedQuestion } from "@shared/upload";
import { marks } from "../../lib/format";
import styles from "./UploadResult.module.css";

type Topics = SubjectFile["syllabusTopics"];
type Props = { paper: UploadedPaper; topics: Topics; onPick: (q: UploadedQuestion, topic: string) => void };

/** The questions that still need a topic. Nothing when there are none. */
export function OpenPicks({ paper, topics, onPick }: Props) {
  const open = openPicks(paper);
  if (open.length === 0) return null;
  return (
    <section className={styles.picks} aria-labelledby="picks-title">
      <h2 id="picks-title">not sure about {open.length === 1 ? "this one" : `these ${open.length}`}</h2>
      <ul>
        {open.map((q) => (
          <Pick key={q.id} q={q} options={(paper.matches[q.id]?.options ?? []).map((o) => o.topic)} topics={topics} onPick={(t) => onPick(q, t)} />
        ))}
      </ul>
    </section>
  );
}

/** Every question, with its topic. Only the student who added the paper can change one. */
export function AllQuestions({ paper, topics, onPick }: Omit<Props, "onPick"> & { onPick: Props["onPick"] | null }) {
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
              <TopicSelect q={q} value={topicOf(paper, q.id) ?? ""} topics={topics} onPick={(t) => onPick(q, t)} />
            ) : (
              <p className={styles.small}>{topicOf(paper, q.id) ?? "no topic yet"}</p>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

type PickProps = { q: UploadedQuestion; options: string[]; topics: Topics; onPick: (topic: string) => void };

function Pick({ q, options, topics, onPick }: PickProps) {
  return (
    <li>
      <p className={styles.question}>
        <b>{q.qno}</b> {q.text}
      </p>
      <p className={styles.ask}>{options.length === 2 ? "is this…" : options.length === 1 ? "is this really…" : "what is this about?"}</p>
      <div className={styles.options}>
        {options.map((topic) => (
          <button key={topic} type="button" onClick={() => onPick(topic)}>
            {topic}
          </button>
        ))}
        <TopicSelect q={q} value="" topics={topics} onPick={onPick} />
      </div>
    </li>
  );
}

function TopicSelect({ q, value, topics, onPick }: { q: UploadedQuestion; value: string; topics: Topics; onPick: (topic: string) => void }) {
  const units = [...new Set(topics.map((t) => t.unit))];
  return (
    <select aria-label={`Topic of question ${q.qno}`} value={value} onChange={(e) => e.target.value && onPick(e.target.value)} className={styles.select}>
      {value === "" && <option value="">another topic</option>}
      {units.map((unit) => (
        <optgroup key={unit} label={unit}>
          {topics
            .filter((t) => t.unit === unit)
            .map((t) => (
              <option key={t.topic} value={t.topic}>
                {t.topic}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
