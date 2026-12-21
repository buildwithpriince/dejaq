// "scan done." A paper that was sent has been read: what came out of it, and what the student still
// has to do, on whatever page they are by now. Mounted once, around every page.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { examName, withTopics } from "@shared/own";
import { openPicks } from "@shared/upload";
import { plural } from "../../lib/format";
import { problemOf, useOwn } from "../../lib/own";
import { seen, useLanded, type Landed } from "../../lib/reading";
import { InkStamp } from "../stamp";
import styles from "./ScanDone.module.css";

/** Pages where something is being filled in or shown full screen. It waits until they are left. */
const NOT_HERE = /^\/(start|account|subjects\/new|s\/[^/]+\/(add|topics|wrapped))\/?$/;
const PREVIEW = 3;
/** Enough of a question to recognise it. */
const short = (text: string) => (text.length <= 90 ? text : `${text.slice(0, 84).replace(/\s+\S*$/, "")}…`);

export function ScanDone() {
  const landed = useLanded();
  const { pathname } = useLocation();
  const [free, setFree] = useState(false);
  const first = landed[0];

  // Never on top of another window, a running mock or a game.
  useEffect(() => {
    setFree(false);
    if (!first || NOT_HERE.test(pathname)) return;
    const look = () => {
      if (document.querySelector("dialog[open], [data-one-task]")) return;
      window.clearInterval(timer);
      setFree(true);
    };
    const timer = window.setInterval(look, 1000);
    look();
    return () => window.clearInterval(timer);
  }, [first, pathname]);

  return first && free ? <Done key={first.id} paper={first} /> : null;
}

function Done({ paper: { id, code, problem } }: { paper: Landed }) {
  const own = useOwn(code);
  const subject = own.state === "ready" ? own.data.subject : null;
  const paper = subject?.papers.find((p) => p.id === id);
  const missing = !problem && own.state !== "loading" && !paper;
  useEffect(() => {
    if (missing) seen(id); // deleted meanwhile, or the subject was left
  }, [missing, id]);

  if (problem)
    return (
      <Window id={id} title="that didn't scan">
        <p className={styles.what}>{subject?.name}</p>
        <p className={styles.text}>{problemOf(problem)}</p>
        <div className={styles.buttons}>
          <Link to={`/s/${code}/add`} onClick={() => seen(id)}>
            try again
          </Link>
          <Close id={id}>not now</Close>
        </div>
      </Window>
    );
  if (!subject || !paper) return null;

  const content = withTopics(paper.content, subject.topics);
  const open = openPicks(content);
  const look = `/s/${code}/papers/${id}`;
  return (
    <Window id={id} title="scan done">
      <InkStamp shape="box" tone="green" rotate={-7} land className={styles.stamp}>
        SCANNED
      </InkStamp>
      <p className={styles.what}>{subject.name}</p>
      <p className={styles.text}>
        {examName(paper)}: {plural(content.questions.length, "question")}, {content.paper.maxMarks} marks.
      </p>
      {open.length > 0 ? (
        <div className={styles.todo}>
          <h3>{plural(open.length, "question needs", "questions need")} you</h3>
          <p>We weren't sure which topic {open.length === 1 ? "it is" : "they are"} about. Pick one for each, so your radar gets them right.</p>
          <ul>
            {open.slice(0, PREVIEW).map((q) => (
              <li key={q.id}>
                <b>{q.qno}</b> {short(q.text)}
              </li>
            ))}
          </ul>
          {open.length > PREVIEW && <p>and {open.length - PREVIEW} more</p>}
        </div>
      ) : (
        <p className={styles.text}>Every question found its topic. Nothing left for you to do.</p>
      )}
      <div className={styles.buttons}>
        <Link to={open.length > 0 ? look : `/s/${code}`} onClick={() => seen(id)}>
          {open.length > 0 ? "sort them now" : "see the radar"}
        </Link>
        {open.length > 0 ? (
          <Close id={id}>later</Close>
        ) : (
          <Link to={look} onClick={() => seen(id)}>
            look at the paper
          </Link>
        )}
      </div>
    </Window>
  );
}

function Window({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className={styles.window} aria-labelledby="scan-title" onCancel={() => seen(id)} onClose={() => seen(id)}>
      <h2 id="scan-title">
        {title}
        <span>.</span>
      </h2>
      {children}
    </dialog>
  );
}

/** Counts at once: the browser says "closed" a moment later, and by then the page may be gone. */
const Close = ({ id, children }: { id: string; children: string }) => (
  <button
    type="button"
    onClick={(e) => {
      e.currentTarget.closest("dialog")?.close();
      seen(id);
    }}
  >
    {children}
  </button>
);
