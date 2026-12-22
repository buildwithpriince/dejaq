// /s/:code/papers/:id: one paper of a student's subject. Look at it, sort its questions, say it's
// the real one, report it, or take your own back.

import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { examName, OWN_CODE, PAPER_REASONS, withTopics, type OwnPaper, type OwnSubject, type PaperReason } from "@shared/own";
import { openPicks, type UploadedQuestion } from "@shared/upload";
import { ChevronRight } from "../../components/Icons";
import sheet from "../../components/report/Report.module.css";
import { cx } from "../../components/stamp/style";
import { Steps } from "../../components/steps/Steps";
import { plural } from "../../lib/format";
import { confirmPaper, deletePaper, keepPrivate, pickPaperTopic, reportPaper, standing, useOwn } from "../../lib/own";
import NotFound from "../NotFound";
import { AllQuestions, OpenPicks } from "../upload/Picks";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import { PaperPages } from "./PaperPages";
import { NotNow } from "./Subjects";
import styles from "./Own.module.css";
import { useSubjectBase, useSubjectCode } from "../../lib/subjectCode";

export default function OwnPaperPage() {
  const { id } = useParams();
  const code = useSubjectCode() ?? "";
  const base = useSubjectBase();
  const own = useOwn(OWN_CODE.test(code) ? code : undefined);
  if (!OWN_CODE.test(code)) return <NotFound />;
  const paper = own.state === "ready" ? own.data.subject.papers.find((p) => p.id === id) : undefined;
  return (
    <main className={cx(you.page, styles.page, styles.paperPage)}>
      <PageTop back={{ to: `${base}/papers`, label: "all papers" }} />
      {own.state === "loading" && <p role="status">finding the paper…</p>}
      {own.state === "error" && <NotNow status={own.status} next={`${base}/papers`} />}
      {own.state === "ready" && !paper && (
        <section className={styles.gate}>
          <h1 className={you.title}>gone.</h1>
          <p role="status">This paper isn't here anymore. It was taken back, or it's being checked after a report.</p>
          <Link to={`${base}/papers`} className={you.primary}>
            the other papers
          </Link>
        </section>
      )}
      {own.state === "ready" && paper && <Paper key={paper.id} subject={own.data.subject} paper={paper} />}
    </main>
  );
}

function Paper({ subject, paper }: { subject: OwnSubject; paper: OwnPaper }) {
  const base = useSubjectBase();
  const { code } = subject;
  const { id, mine } = paper;
  const navigate = useNavigate();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const content = withTopics(paper.content, subject.topics);
  const papers = `${base}/papers`;
  const radar = { to: base, label: "the radar" };

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      await work();
    } catch {
      setProblem("that didn't work. check your connection and try again.");
    }
    setBusy(false);
  };
  const pick = (q: UploadedQuestion, topic: string) => pickPaperTopic(code, id, q.id, topic);
  // Another paper of yours that still has something to do comes before the radar.
  const todo = subject.papers.find((p) => p.id !== id && p.mine && openPicks(withTopics(p.content, subject.topics)).length > 0);
  const next = todo ? { to: `${papers}/${todo.id}`, label: `sort ${examName(todo)}` } : radar;

  return (
    <>
      <header className={styles.head}>
        <p>{subject.name}</p>
        <h1>
          {examName(paper)}
          <span>.</span>
        </h1>
        <p className={styles.facts}>
          <span>{plural(content.questions.length, "question")}</span>
          <span>{content.paper.maxMarks} marks</span>
          <span>{standing(paper)}</span>
        </p>
      </header>
      {paper.takenDown && <p className={styles.note}>We had to take this one out of the shared papers. You keep the questions for your own radar.</p>}
      {paper.hidden && <p className={styles.note}>Someone reported it, so only you see it until we've looked at it.</p>}
      <p role="alert" className={you.problem}>
        {problem}
      </p>

      <div className={cx(styles.look, paper.pages === 0 && styles.alone)}>
        <div className={styles.work}>
          {mine ? (
            <OpenPicks paper={content} topics={subject.topics} onPick={pick}>
              <Link to={next.to}>
                {todo ? next.label : "see the radar"} <ChevronRight />
              </Link>
            </OpenPicks>
          ) : (
            <section className={styles.check} aria-label="Check it">
              {paper.confirmedByMe ? (
                <p role="status">You said this is the real paper. Thanks.</p>
              ) : (
                <>
                  <h2>did you sit this one?</h2>
                  <p>A classmate added it. Say if it's the real paper, so everyone can trust it.</p>
                  <button type="button" className={you.primary} aria-disabled={busy} onClick={() => void run(() => confirmPaper(code, id))}>
                    it's the real paper
                  </button>
                </>
              )}
            </section>
          )}

          <AllQuestions paper={content} topics={subject.topics} onPick={mine ? (q, topic) => void run(() => pick(q, topic)) : null} />

          <div className={styles.actions}>
            {!mine &&
              (paper.reportedByMe ? (
                <p role="status" className={styles.note}>
                  You reported this one. A human looks at it.
                </p>
              ) : (
                <ReportPaper onReport={(reason) => reportPaper(code, id, reason)} />
              ))}
            {mine && paper.shared && (
              <button
                type="button"
                className={you.quiet}
                onClick={() => window.confirm("Keep this paper to yourself? Your course loses it and its pictures are deleted.") && void run(() => keepPrivate(code, id))}
              >
                stop sharing it
              </button>
            )}
            {mine && (
              <button
                type="button"
                className={you.quiet}
                onClick={() =>
                  window.confirm("Delete this paper and everything we read from it?") &&
                  void run(async () => {
                    await deletePaper(code, id);
                    navigate(papers, { replace: true });
                  })
                }
              >
                delete it
              </button>
            )}
          </div>
        </div>
        {paper.pages > 0 && <PaperPages id={id} count={paper.pages} />}
      </div>
      <Steps label="Where to go from here" back={{ to: papers, label: "all papers" }} next={next} />
    </>
  );
}

const REASON: Record<PaperReason, string> = {
  wrong: "it's not the real paper, or the wrong one",
  names: "there's a name or a number of a person on it",
  "not-allowed": "it isn't allowed to be shared",
  rude: "it's offensive",
};

function ReportPaper({ onReport }: { onReport: (reason: PaperReason) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<PaperReason | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason || state === "busy") return;
    setState("busy");
    try {
      await onReport(reason);
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <button type="button" className={you.quiet} onClick={() => dialog.current?.showModal()}>
        report it
      </button>
      <dialog ref={dialog} className={sheet.sheet} aria-label="Report this paper">
        <form id="report-paper" onSubmit={(e) => void submit(e)}>
          <fieldset>
            <legend>what's wrong with it?</legend>
            {PAPER_REASONS.map((r) => (
              <label key={r}>
                <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                {REASON[r]}
              </label>
            ))}
          </fieldset>
          {state === "failed" && <p role="alert">that didn't send. try again.</p>}
        </form>
        <div className={sheet.buttons}>
          <button type="submit" form="report-paper" aria-disabled={!reason || state === "busy"}>
            send it
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            never mind
          </button>
        </div>
      </dialog>
    </>
  );
}
