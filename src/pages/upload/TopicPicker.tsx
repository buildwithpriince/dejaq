// Every topic of a subject in its own window, with a search. A syllabus has 70 topics or more: the
// browser's own dropdown covered half the page with them and ran into its top edge.

import { useEffect, useRef, useState } from "react";
import type { SubjectFile } from "@shared/subject";
import { CheckIcon, ChevronDown, CloseIcon } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { PC, useMedia } from "../../lib/useMedia";
import styles from "./TopicPicker.module.css";

export type Topics = SubjectFile["syllabusTopics"];
type Props = { qno: string; value: string; topics: Topics; onPick: (topic: string) => void; className?: string | undefined };

export function TopicPicker({ qno, value, topics, onPick, className }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={cx(styles.open, className)} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span>
          {value || "another topic"}
          <span className="dq-sr">, topic of question {qno}</span>
        </span>
        <ChevronDown />
      </button>
      {open && (
        <List
          qno={qno}
          value={value}
          topics={topics}
          onClose={() => setOpen(false)}
          onPick={(topic) => {
            setOpen(false);
            if (topic !== value) onPick(topic);
          }}
        />
      )}
    </>
  );
}

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function List({ qno, value, topics, onPick, onClose }: Omit<Props, "className"> & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const pc = useMedia(PC);
  useEffect(() => {
    const d = dialog.current;
    if (!d || d.open) return;
    d.showModal();
    // On a phone the keyboard would cover the list before you have seen it.
    if (pc) search.current?.focus();
    d.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "center" });
  }, [pc]);

  const words = plain(text).split(" ").filter(Boolean);
  const found = topics.filter((t) => {
    const name = plain(`${t.unit} ${t.topic}`);
    return words.every((w) => name.includes(w));
  });
  const units = [...new Set(found.map((t) => t.unit))];

  return (
    <dialog ref={dialog} className={styles.window} aria-labelledby="topic-title" onClose={onClose}>
      <header>
        <h2 id="topic-title">topic of {qno}</h2>
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>
          <CloseIcon />
        </button>
      </header>
      <input ref={search} type="search" aria-label="search the topics" placeholder={`search ${topics.length} topics`} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
      <div className={styles.list} role="group" aria-label="Topics">
        {units.map((unit) => (
          <section key={unit}>
            <h3>{unit.toLowerCase()}</h3>
            {found
              .filter((t) => t.unit === unit)
              .map((t) => (
                <button key={t.topic} type="button" aria-pressed={t.topic === value} onClick={() => onPick(t.topic)}>
                  {t.topic}
                  {t.topic === value && <CheckIcon size={18} />}
                </button>
              ))}
          </section>
        ))}
        {found.length === 0 && <p role="status">no topic with that name. try one word of it.</p>}
      </div>
    </dialog>
  );
}
