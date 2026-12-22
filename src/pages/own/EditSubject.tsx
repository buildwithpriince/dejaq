// /subjects/new: a name and a topic list. /s/:code/topics: the same list again, to change it.

import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { OWN_CODE, parseTopics, SUBJECT_NAME_MAX, topicsAsText, type OwnSubject } from "@shared/own";
import { cx } from "../../components/stamp/style";
import { Progress } from "../../components/steps/Steps";
import { addSubject, saveTopics, useOwn, useOwnList } from "../../lib/own";
import { HttpError } from "../../lib/subjects";
import NotFound from "../NotFound";
import field from "../you/Account.module.css";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import { NotNow, TellUsFirst } from "./Subjects";
import { problemWith, TopicsEditor } from "./TopicsEditor";
import styles from "./Own.module.css";
import { useSubjectBase, useSubjectCode } from "../../lib/subjectCode";

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function NewSubject() {
  const [list] = useOwnList();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const rows = list.state === "ready" ? [...list.data.mine, ...list.data.course] : [];
  const same = plain(name) && rows.find((s) => plain(s.name) === plain(name));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const topics = parseTopics(text);
    const wrong = name.trim().length < 2 ? "what's the subject called?" : problemWith(topics);
    if (wrong) return setProblem(wrong);
    setBusy(true);
    setProblem("");
    try {
      navigate(`/s/${await addSubject(name, topics)}`, { replace: true });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 0;
      setProblem(
        status === 409
          ? "your list is full. leave a subject you're done with."
          : status === 400
            ? "that name won't work. use letters, numbers and simple signs."
            : "that didn't save. check your connection and try again.",
      );
      setBusy(false);
    }
  };

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={{ to: "/subjects", label: "all subjects" }} />
      <Progress at={2} />
      <h1 className={you.title}>
        a new subject<span>.</span>
      </h1>
      {list.state === "error" && <NotNow status={list.status} next="/subjects/new" />}
      {list.state === "ready" && !list.data.ready && <TellUsFirst next="/subjects/new" />}
      {(list.state === "loading" || (list.state === "ready" && list.data.ready)) && (
        <form className={cx(field.form, styles.form)} onSubmit={(e) => void submit(e)} noValidate>
          <div className={field.field}>
            <label className={field.label} htmlFor="name">
              name
            </label>
            <input id="name" value={name} maxLength={SUBJECT_NAME_MAX} autoComplete="off" placeholder="like on the exam paper" onChange={(e) => setName(e.target.value)} />
            {same && (
              <p className={field.hint}>
                Your course already has one with this name. <Link to="/subjects">Look at the list</Link> first: sharing one means more papers for everyone.
              </p>
            )}
            <p className={field.hint}>Students in your course and semester see this name and the topics, never who added them.</p>
          </div>
          <TopicsEditor text={text} onText={setText} />
          <Send problem={problem} busy={busy} label="add the subject" />
        </form>
      )}
    </main>
  );
}

const Send = ({ problem, busy, label }: { problem: string; busy: boolean; label: string }) => (
  <div className={field.send}>
    <p role="status" className={you.problem}>
      {problem}
    </p>
    <button type="submit" className={you.primary} aria-disabled={busy}>
      {busy ? "saving…" : label}
    </button>
  </div>
);

export function EditTopics() {
  const code = useSubjectCode() ?? "";
  const base = useSubjectBase();
  const own = useOwn(OWN_CODE.test(code) ? code : undefined);
  if (!OWN_CODE.test(code)) return <NotFound />;
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={{ to: `${base}/papers`, label: "papers" }} />
      <h1 className={you.title}>
        its topics<span>.</span>
      </h1>
      {own.state === "loading" && <p role="status">loading…</p>}
      {own.state === "error" && <NotNow status={own.status} next={`${base}/topics`} />}
      {own.state === "ready" && !own.data.subject.canEdit && (
        <section className={styles.gate}>
          <p role="status">Only the student who added {own.data.subject.name} can change its topics.</p>
          <Link to={`${base}/papers`} className={you.primary}>
            back to it
          </Link>
        </section>
      )}
      {own.state === "ready" && own.data.subject.canEdit && <Topics subject={own.data.subject} />}
    </main>
  );
}

function Topics({ subject }: { subject: OwnSubject }) {
  const [text, setText] = useState(() => topicsAsText(subject.topics));
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const topics = parseTopics(text);
    const wrong = problemWith(topics);
    if (wrong) return setProblem(wrong);
    setBusy(true);
    setProblem("");
    try {
      await saveTopics(subject.code, topics);
      navigate(`/s/${subject.code}/papers`);
    } catch {
      setProblem("that didn't save. check your connection and try again.");
      setBusy(false);
    }
  };
  return (
    <>
      <p className={you.lead}>
        {subject.name}. Questions whose topic you take off the list ask for a new one.
        {subject.students > 1 && ` ${subject.students} students use this list.`}
      </p>
      <form className={cx(field.form, styles.form)} onSubmit={(e) => void submit(e)} noValidate>
        <TopicsEditor text={text} onText={setText} />
        <Send problem={problem} busy={busy} label="save the topics" />
      </form>
    </>
  );
}
