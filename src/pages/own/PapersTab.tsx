// /s/:code/papers: what the radar of a student's subject is built from.

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { countedPapers, SESSION_NAMES, withTopics, type OwnPaper, type OwnSubject } from "@shared/own";
import type { UploadView } from "@shared/types";
import { openPicks } from "@shared/upload";
import { ChevronRight } from "../../components/Icons";
import { Disclaimer } from "../../components/Disclaimer";
import { plural } from "../../lib/format";
import { leaveSubject, problemOf, removeJob, standing, useOwn, useReading } from "../../lib/own";
import shared from "../subject/Subject.module.css";
import you from "../you/You.module.css";
import styles from "./Own.module.css";

export const examName = (p: OwnPaper) => `${SESSION_NAMES[p.content.paper.session]} ${p.content.paper.year}`;

export default function PapersTab() {
  const { code } = useParams();
  const own = useOwn(code);
  return own.state === "ready" ? <Papers subject={own.data.subject} jobs={own.data.jobs} canRead={own.data.canRead} /> : null;
}

function Papers({ subject, jobs, canRead }: { subject: OwnSubject; jobs: UploadView[]; canRead: boolean }) {
  const { code } = subject;
  const navigate = useNavigate();
  const [problem, setProblem] = useState("");
  useReading(code, jobs.find((j) => j.status === "processing"));
  const counted = new Set(countedPapers(subject.papers).map((p) => p.id));
  const papers = [...subject.papers].sort((a, b) => b.content.paper.year - a.content.paper.year);

  const run = async (work: () => Promise<void>) => {
    setProblem("");
    try {
      await work();
    } catch {
      setProblem("that didn't work. check your connection and try again.");
    }
  };
  const leave = () => {
    const mine = subject.papers.some((p) => p.mine);
    const text = mine
      ? "Take this subject off your list? Papers only you see are deleted. Shared ones stay for your course, without a link to you."
      : "Take this subject off your list? You can add it again later.";
    if (!window.confirm(text)) return;
    void run(async () => {
      await leaveSubject(code);
      navigate("/subjects");
    });
  };

  return (
    <section aria-label="Papers" className={`${shared.tabPanel} ${styles.papers}`}>
      {subject.papers.length === 0 && jobs.length === 0 && (
        <p className={styles.big}>no papers yet. add one and the radar starts.</p>
      )}
      <ul className={styles.rows}>
        {jobs.map((j) => (
          <li key={j.id}>
            <div>
              <span>
                <b>{j.year}</b>
                <small role="status">{j.status === "processing" ? "being read. this can take a minute or two." : problemOf(j.problem)}</small>
              </span>
              {j.status !== "processing" && (
                <button type="button" className={you.quiet} aria-label={`remove the ${j.year} paper that couldn't be read`} onClick={() => void run(() => removeJob(code, j.id))}>
                  remove
                </button>
              )}
            </div>
          </li>
        ))}
        {papers.map((p) => {
          const picks = p.mine ? openPicks(withTopics(p.content, subject.topics)).length : 0;
          return (
            <li key={p.id}>
              <Link to={`/s/${code}/papers/${p.id}`}>
                <span>
                  <b>{examName(p)}</b>
                  <small>{standing(p)}</small>
                  {!counted.has(p.id) && <small>the same exam is in here twice. it counts once.</small>}
                  {picks > 0 && <small className={styles.todo}>{plural(picks, "question needs", "questions need")} a topic</small>}
                </span>
                <ChevronRight />
              </Link>
            </li>
          );
        })}
      </ul>

      <p role="alert" className={you.problem}>
        {problem}
      </p>
      {!canRead && <p className={styles.none}>the reader is off for now, so new papers have to wait.</p>}
      <Link to={`/s/${code}/add`} className={you.primary}>
        add a paper
      </Link>
      <p className={styles.about}>
        {plural(subject.topics.length, "topic")}, {plural(subject.students, "student")}. Classmates find this subject on their own list, under “from your course”.
      </p>
      <p className={styles.links}>
        {subject.canEdit && (
          <Link to={`/s/${code}/topics`} className={you.textLink}>
            change the topics
          </Link>
        )}
        <button type="button" className={you.quiet} onClick={leave}>
          leave this subject
        </button>
      </p>
      <Disclaimer className={shared.disclaimer} />
    </section>
  );
}
