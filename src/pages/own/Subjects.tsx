// /subjects: the subjects this student added or joined, the ones their course has, and ours.

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { OwnSubjectRow } from "@shared/own";
import type { SubjectSummary } from "@shared/types";
import { MineButton } from "../../components/MineButton";
import { Progress } from "../../components/steps/Steps";
import { ChevronRight } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { joinSubject, useOwnList } from "../../lib/own";
import { HttpError, useAccountsOn, useSubjects } from "../../lib/subjects";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./Own.module.css";

export default function Subjects() {
  const subjects = useSubjects();
  const accountsOn = useAccountsOn();
  const added = subjects.state === "ready" ? subjects.data.filter((s) => s.status === "open" && s.mine) : [];
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={{ to: "/", label: "home" }} />
      <h1 className={you.title}>
        your subjects<span>.</span>
      </h1>
      {subjects.state === "loading" && <p role="status">finding your subjects…</p>}
      {accountsOn && (
        <>
          <p className={you.lead}>Any subject, any university. Add it once, and students in the same course and semester can use it too.</p>
          <Own added={added} />
        </>
      )}
      {subjects.state === "ready" && !accountsOn && <OnList added={added} />}
      {subjects.state === "error" && (
        <p role="status">
          That didn't load. Check your connection.{" "}
          {subjects.retry && (
            <button type="button" className={you.primary} onClick={subjects.retry}>
              try again
            </button>
          )}
        </p>
      )}
      {subjects.state === "ready" && <Ours list={subjects.data} />}
    </main>
  );
}

function Own({ added }: { added: SubjectSummary[] }) {
  const [list, reload] = useOwnList();
  return (
    <>
      {!(list.state === "ready" && list.data.ready) && <OnList added={added} />}
      {list.state === "loading" && <p role="status">finding your subjects…</p>}
      {list.state === "error" && <NotNow status={list.status} next="/subjects" onRetry={reload} />}
      {list.state === "ready" && !list.data.ready && <TellUsFirst next="/subjects" />}
      {list.state === "ready" && list.data.ready && <Lists added={added} mine={list.data.mine} course={list.data.course} onChange={reload} />}
    </>
  );
}

/** Ours that are on the student's list, while there is nothing of their own to show with them. */
function OnList({ added }: { added: SubjectSummary[] }) {
  if (added.length === 0) return null;
  return (
    <section aria-labelledby="mine" className={styles.ours}>
      <h2 id="mine">on your list</h2>
      <ul className={styles.rows}>
        <Added list={added} />
      </ul>
    </section>
  );
}

const Added = ({ list }: { list: SubjectSummary[] }) =>
  list.map((s) => (
    <li key={s.code}>
      <Link to={`/s/${s.code}`}>
        <span>
          <b>{s.name}</b>
          <small>{counts(s)}</small>
        </span>
        <ChevronRight />
      </Link>
    </li>
  ));

const counts = (s: SubjectSummary) => `${plural(s.papers ?? 0, "paper")} · ${plural(s.questions ?? 0, "question")}`;

/** The subjects we made ourselves. They work without a login. */
function Ours({ list }: { list: SubjectSummary[] }) {
  const locked = list.filter((s) => s.status === "locked").length;
  return (
    <section aria-labelledby="ours" className={styles.ours}>
      <h2 id="ours">ready to use</h2>
      <p className={styles.none}>Made by us from MSU Baroda papers. No login needed.</p>
      <ul className={styles.rows}>
        {list
          .filter((s) => s.status === "open")
          .map((s) => (
            <li key={s.code} className={styles.pair}>
              <Link to={`/s/${s.code}`}>
                <span>
                  <b>{s.name}</b>
                  <small>{counts(s)}</small>
                </span>
              </Link>
              <MineButton code={s.code} name={s.name} mine={s.mine === true} className={styles.go} />
            </li>
          ))}
        {locked > 0 && (
          <li>
            <Link to="/unlock">
              <span>
                <b>{plural(locked, "locked subject")}</b>
                <small>bring 2 friends or an old paper to declassify (unlock) them</small>
              </span>
              <span className={styles.go}>declassify</span>
            </Link>
          </li>
        )}
        <li>
          <Link to="/upload">
            <span>
              <b>got a paper for one of these?</b>
              <small>get a radar made from it, only for you</small>
            </span>
            <ChevronRight />
          </Link>
        </li>
      </ul>
      {list.some((s) => s.status === "soon") && (
        <p className={styles.none}>
          Papers landing soon:{" "}
          {list
            .filter((s) => s.status === "soon")
            .map((s) => s.shortName)
            .join(", ")}
          .
        </p>
      )}
    </section>
  );
}

function Lists({ added, mine, course, onChange }: { added: SubjectSummary[]; mine: OwnSubjectRow[]; course: OwnSubjectRow[]; onChange: () => void }) {
  const navigate = useNavigate();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");
  const join = async (s: OwnSubjectRow) => {
    if (busy) return;
    setBusy(s.code);
    setProblem("");
    try {
      await joinSubject(s.code);
      navigate(`/s/${s.code}`);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 0;
      setProblem(status === 409 ? "your list is full. leave a subject you're done with." : status === 404 ? "that subject is gone." : "that didn't work. try again.");
      if (status === 404) onChange();
      setBusy("");
    }
  };
  return (
    <div className={styles.lists}>
      <section aria-labelledby="mine">
        <h2 id="mine">on your list</h2>
        {mine.length + added.length === 0 && (
          <>
            <Progress at={2} />
            <p className={styles.none}>nothing here yet. add the subject you study, then its first paper.</p>
          </>
        )}
        <ul className={styles.rows}>
          {mine.map((s) => (
            <li key={s.code}>
              <Link to={`/s/${s.code}`}>
                <span>
                  <b>{s.name}</b>
                  <small>{facts(s)}</small>
                </span>
                <ChevronRight />
              </Link>
            </li>
          ))}
          <Added list={added} />
        </ul>
        <Link to="/subjects/new" className={you.primary}>
          add a new subject
        </Link>
      </section>

      {course.length > 0 && (
        <section aria-labelledby="course">
          <h2 id="course">from your course</h2>
          <ul className={styles.rows}>
            {course.map((s) => (
              <li key={s.code}>
                <button type="button" aria-disabled={busy !== ""} onClick={() => void join(s)}>
                  <span>
                    <b>{s.name}</b>
                    <small>{facts(s)}</small>
                  </span>
                  <span className={styles.go}>{busy === s.code ? "adding…" : "add"}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p role="status" className={you.problem}>
        {problem}
      </p>
    </div>
  );
}

const facts = (s: OwnSubjectRow) => `${s.papers === 0 ? "no papers yet" : plural(s.papers, "paper")} · ${plural(s.topics, "topic")} · ${plural(s.students, "student")}`;

/** These pages need a login and Supabase. Says which one is missing. */
export function NotNow({ status, next, onRetry }: { status: number; next: string; onRetry?: () => void }) {
  const login = status === 401 || status === 403;
  return (
    <section className={styles.gate}>
      <p role="status">
        {login
          ? "Log in first, so your subjects are there on every device and only your course sees what you share."
          : status === 404
            ? "This subject isn't on your list. If your course has it, you'll find it there."
            : status === 503
              ? "Your own subjects are on a break right now. Try again in a while. The ready-made ones still work."
              : "That didn't load. Check your connection."}
      </p>
      {login ? (
        <Link to={`/account?next=${next}`} className={you.primary}>
          log in
        </Link>
      ) : status === 404 ? (
        <Link to="/subjects" className={you.primary}>
          my subjects
        </Link>
      ) : (
        onRetry && (
          <button type="button" className={you.primary} onClick={onRetry}>
            try again
          </button>
        )
      )}
    </section>
  );
}

/** Logged in, but the page about college and course isn't filled in. */
export const TellUsFirst = ({ next }: { next: string }) => (
  <section className={styles.gate}>
    <p role="status">First tell us what you study. That's how we find the students who sit the same exam.</p>
    <Link to={`/account?next=${next}`} className={you.primary}>
      fill it in
    </Link>
  </section>
);
