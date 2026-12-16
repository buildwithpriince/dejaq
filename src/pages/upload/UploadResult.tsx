// /upload/:id: being read → "not sure: X or Y?" → your own radar. For a contributed
// paper: where it is in the review.

import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { CATALOG } from "@shared/catalog";
import { requiredMarks, roundMarks, type SubjectFile } from "@shared/subject";
import type { UploadView } from "@shared/types";
import { alreadyHave, openPicks, personalRadar, topicOf, UPLOAD_ID, type UploadedPaper, type UploadedQuestion } from "@shared/upload";
import { Disclaimer } from "../../components/Disclaimer";
import { InkStamp } from "../../components/stamp";
import { cx } from "../../components/stamp/style";
import { marks, plural, yy } from "../../lib/format";
import { useSubject } from "../../lib/subjects";
import { pickTopic, PROBLEM, useUpload } from "../../lib/uploads";
import { PC, useMedia } from "../../lib/useMedia";
import NotFound from "../NotFound";
import { HeatTable } from "../subject/HeatTable";
import radarStyles from "../subject/Subject.module.css";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./UploadResult.module.css";

export default function UploadResult() {
  const { id } = useParams();
  if (!id || !UPLOAD_ID.test(id)) return <NotFound />;
  return <Result key={id} id={id} />;
}

function Result({ id }: { id: string }) {
  const [upload, show] = useUpload(id);
  if (upload.state === "error" && upload.status === 404) return <NotFound />;
  if (upload.state === "ready" && upload.data.result) return <Ready view={upload.data} paper={upload.data.result} onChange={show} />;

  const view = upload.state === "ready" ? upload.data : null;
  const reading = view?.status === "processing";
  return (
    <main className={cx(you.page, styles.page, styles.note)} aria-busy={upload.state === "loading" || reading}>
      <PageTop />
      <div className={styles.message}>
        {upload.state === "error" && (
          <Message title="that didn't load" text="check your connection and refresh. your paper is still there." />
        )}
        {upload.state === "loading" && <p role="status">finding your paper…</p>}
        {view && reading && (
          <>
            <Scan />
            <Message
              title={view.purpose === "personal" ? "reading it" : "checking the heading"}
              text="this can take a minute or two. stay here, or come back later: it's on your upload page."
            />
          </>
        )}
        {view?.status === "failed" && (
          <Message title="no luck" text={PROBLEM[view.problem ?? "unreadable"]}>
            <Link to="/upload" className={you.primary}>
              try another file
            </Link>
          </Message>
        )}
        {view?.status === "pending_review" && (
          <Message title="in the queue" text="a human looks at every old paper before it counts. once it's approved, your unlock is on the declassify page.">
            <Link to="/unlock" className={you.primary}>
              see my unlocks
            </Link>
          </Message>
        )}
        {view?.status === "approved" && (
          <Message title="it's in" text="one unlock is yours, and so is this stamp.">
            <InkStamp shape="box" tone="green" rotate={-7} className={styles.legend}>
              LEGEND
            </InkStamp>
            <Link to="/unlock" className={you.primary}>
              use my unlock
            </Link>
          </Message>
        )}
        {view?.status === "rejected" && (
          <Message title="not this one" text="maybe we have it already, or it was hard to read. no hard feelings, another one is welcome.">
            <Link to="/upload?for=unlock" className={you.primary}>
              send another
            </Link>
          </Message>
        )}
      </div>
    </main>
  );
}

function Message({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div>
      <div role="status">
        <h1 className={you.title}>
          {title}
          <span>.</span>
        </h1>
        <p className={you.lead}>{text}</p>
      </div>
      {children}
    </div>
  );
}

/** A sheet with a line of light going over it. */
const Scan = () => (
  <span className={styles.scan} aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
    <i />
  </span>
);

// ---------------------------------------------------------------- the radar

type ReadyProps = { view: UploadView; paper: UploadedPaper; onChange: (v: UploadView) => void };

function Ready({ view, paper, onChange }: ReadyProps) {
  const subject = useSubject(view.subject);
  const entry = CATALOG.find((c) => c.code === view.subject)!;
  const kicker = `${entry.shortName} ${yy(view.year)} · ${plural(paper.questions.length, "question")} · ${paper.paper.maxMarks} marks`;
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop>
        <Link to="/upload" className={you.textLink}>
          all my papers
        </Link>
      </PageTop>
      <p className={cx(you.kicker, styles.kicker)}>{kicker}</p>
      <h1 className={you.title}>
        your paper, stamped<span>.</span>
      </h1>
      {view.printedYear !== null && view.printedYear !== view.year && (
        <p className={styles.heads}>
          Heads up: the paper itself seems to say {view.printedYear}. We went with your {view.year}.
        </p>
      )}
      {subject.state === "loading" && <p role="status">stamping…</p>}
      {subject.state === "error" && <p role="status">the {entry.shortName} papers didn't load. check your connection and refresh.</p>}
      {subject.state === "ready" && <PersonalRadar view={view} paper={paper} subject={subject.data.subject} onChange={onChange} />}
    </main>
  );
}

const PHONE_YEARS = 3;

function PersonalRadar({ view, paper, subject, onChange }: ReadyProps & { subject: SubjectFile }) {
  const pc = useMedia(PC);
  const [problem, setProblem] = useState("");
  const topics = subject.syllabusTopics.filter((t) => t.inCurrentSyllabus);
  const open = openPicks(paper);
  const known = alreadyHave(subject, paper);
  const radar = personalRadar(subject, paper);
  const { year, maxMarks } = paper.paper;
  const others = radar.basedOn.years.filter((y) => y !== year);
  const years = [...(pc ? others : others.slice(-PHONE_YEARS)), year].sort((a, b) => a - b);

  // How much of this paper is about things the other papers asked, too.
  const asked = new Set(radar.topics.filter((t) => others.some((y) => (t.heat[y] ?? 0) > 0)).map((t) => t.topic));
  const repeated = roundMarks(
    paper.questions.filter((q) => asked.has(topicOf(paper, q.id) ?? "")).reduce((sum, q) => sum + requiredMarks(q, paper.paper), 0),
  );

  const pick = async (q: UploadedQuestion, topic: string) => {
    setProblem("");
    try {
      onChange(await pickTopic(view.id, q.id, topic));
    } catch {
      setProblem("that pick didn't save. check your connection and tap it again.");
    }
  };

  return (
    <>
      {open.length > 0 && (
        <section className={styles.picks} aria-labelledby="picks-title">
          <h2 id="picks-title">not sure about {open.length === 1 ? "this one" : `these ${open.length}`}</h2>
          <ul>
            {open.map((q) => (
              <Pick key={q.id} q={q} options={(paper.matches[q.id]?.options ?? []).map((o) => o.topic)} topics={topics} onPick={(t) => void pick(q, t)} />
            ))}
          </ul>
        </section>
      )}
      <p className={you.problem} role="status">
        {problem}
      </p>

      <section aria-label="Your radar" className={cx(radarStyles.tabPanel, radarStyles.radar)}>
        <div>
          <p className={radarStyles.basedOn}>
            BASED ON {plural(radar.basedOn.papers, "PAPER").toUpperCase()}
            {known ? "" : ", ONE IS YOURS"} · REQUIRED MARKS
          </p>
          <HeatTable radar={radar} years={years} mine={year} />
          {years.length < radar.basedOn.years.length && (
            <p className={styles.small}>Older years don't fit here, but they count in the marks on the right.</p>
          )}
        </div>
        <div className={radarStyles.side}>
          <div className={styles.fact}>
            <p>
              <b>
                {marks(repeated)} of {maxMarks} marks
              </b>{" "}
              in your paper are on topics the other {plural(others.length, "paper")} asked too.
            </p>
            {open.length > 0 && <p>Your picks above can still move this.</p>}
            {known && <p>We already had this paper, so it isn't counted twice.</p>}
          </div>
          <div className={styles.actions}>
            <Link to={`/s/${view.subject}/mock`} className={you.primary}>
              print a mock paper
            </Link>
            {!known && <p>Your questions can show up in it, marked "your upload".</p>}
          </div>
          <Disclaimer className={radarStyles.disclaimer} />
        </div>
      </section>

      <details className={styles.all}>
        <summary>every question we read</summary>
        <p>Wrong topic? Change it. Your pick always wins.</p>
        <ol>
          {paper.questions.map((q) => (
            <li key={q.id}>
              <p>
                <b>{q.qno}</b> {q.text} <span>[{marks(q.marks)}]</span>
              </p>
              <TopicSelect q={q} value={topicOf(paper, q.id) ?? ""} topics={topics} onPick={(t) => void pick(q, t)} />
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}

type Topics = SubjectFile["syllabusTopics"];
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
