// /upload: drop a paper in. Yours goes into your own radar; one from 2022 or earlier
// can go to review instead and unlock a subject (SPEC §5 and §6). A paper for a subject the student
// added has its own form, with every page on show: picking that subject here leads there.

import { useState, type DragEvent, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AI_READER } from "@shared/brand";
import { CATALOG } from "@shared/catalog";
import { istDay } from "@shared/time";
import type { UploadView } from "@shared/types";
import { CONTRIBUTION_LAST_YEAR, UPLOAD_FIRST_YEAR, UPLOAD_MIMES, type UploadPurpose } from "@shared/upload";
import { cx } from "../../components/stamp/style";
import { yy } from "../../lib/format";
import { useOwnList } from "../../lib/own";
import { useAccountsOn, useSignedIn, useSubjects } from "../../lib/subjects";
import { removeUpload, UploadError, uploadPaper, useUploads } from "../../lib/uploads";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./Upload.module.css";

const THIS_YEAR = Number(istDay().slice(0, 4));
const yearsDown = (from: number) => Array.from({ length: from - UPLOAD_FIRST_YEAR + 1 }, (_, i) => from - i);

export default function Upload() {
  const [params] = useSearchParams();
  const [purpose, setPurpose] = useState<UploadPurpose>(params.get("for") === "unlock" ? "contribution" : "personal");
  const [list, reload] = useUploads();
  const contributing = purpose === "contribution";
  const paused = !contributing && list.state === "ready" && !list.data.canRead;

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={{ to: "/subjects", label: "all subjects" }} />
      <div className={styles.head}>
        <h1 className={cx(you.title, styles.title)}>
          feed it a paper<span>.</span>
        </h1>
        <p className={cx(you.lead, styles.lead)}>
          {contributing
            ? "Got one from 2022 or earlier? If it's real and we don't have it, you unlock a subject. Legends only."
            : "It gets read, sorted by topic and turned into a radar only you can see."}
        </p>
      </div>

      <Form purpose={purpose} onPurpose={setPurpose} paused={paused} first={params.get("subject") ?? ""} />

      {list.state === "ready" && list.data.uploads.length > 0 && <Mine uploads={list.data.uploads} onChange={reload} />}
    </main>
  );
}

type FormProps = { purpose: UploadPurpose; onPurpose: (p: UploadPurpose) => void; paused: boolean; first: string };

function Form({ purpose, onPurpose, paused, first }: FormProps) {
  const contributing = purpose === "contribution";
  const subjects = useSubjects();
  const accountsOn = useAccountsOn();
  const signedIn = useSignedIn();
  const [list] = useOwnList(signedIn);
  const own = !contributing && list.state === "ready" ? list.data.mine : [];
  const ready = subjects.state === "ready" ? subjects.data.filter((s) => s.status === "open") : [];
  const choices = contributing ? CATALOG : ready;
  const years = yearsDown(contributing ? CONTRIBUTION_LAST_YEAR : THIS_YEAR);

  const [pickedSubject, setSubject] = useState(first);
  const [pickedYear, setYear] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const navigate = useNavigate();
  // Switching between the two purposes keeps what still fits.
  const theirs = own.find((s) => s.code === pickedSubject);
  const subject = theirs || choices.some((s) => s.code === pickedSubject) ? pickedSubject : choices.length === 1 && own.length === 0 ? choices[0]!.code : "";
  const year = years.includes(Number(pickedYear)) ? pickedYear : "";

  const take = (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setProblem((UPLOAD_MIMES as readonly string[]).includes(f.type) ? "" : "that's not a PDF or a photo. PDF, JPG, PNG and WebP work.");
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    take(e.dataTransfer.files[0]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || paused) return;
    if (!file || !subject || !year) {
      setProblem(!subject ? "which subject is it?" : !year ? "which year is it from?" : "pick the file first.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      const view = await uploadPaper({ file, subject, year: Number(year), purpose });
      navigate(`/upload/${view.id}`);
    } catch (err) {
      setProblem(err instanceof UploadError ? err.message : "that didn't send. try again.");
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      <fieldset className={styles.purpose}>
        <legend className="dq-sr">What is it for?</legend>
        <Option value="personal" now={purpose} onPick={onPurpose} title="for my radar" note="only you see it" />
        <Option value="contribution" now={purpose} onPick={onPurpose} title="unlock a subject" note="2022 or older, we review it" />
      </fieldset>

      <div className={styles.fields}>
        <label>
          <span>subject</span>
          <select value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">pick one</option>
            {own.length > 0 ? (
              <>
                <optgroup label="your subjects">
                  <Choices of={own} />
                </optgroup>
                <optgroup label="ready to use">
                  <Choices of={choices} />
                </optgroup>
              </>
            ) : (
              <Choices of={choices} />
            )}
          </select>
        </label>
        <label hidden={theirs !== undefined}>
          <span>year</span>
          <select value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">pick one</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {theirs ? (
        <div className={styles.handover}>
          <h2>{theirs.name}</h2>
          <p>Every page, as a PDF or photos. You see each one before it's sent, can cover a name on it, and choose if your course gets it too.</p>
          <Link to={`/s/${theirs.code}/add`} className={you.primary}>
            add the pages
          </Link>
        </div>
      ) : (
        <>
          <label
            className={cx(styles.slot, over && styles.over, file && styles.fed)}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
          >
            <input type="file" accept={UPLOAD_MIMES.join(",")} onChange={(e) => take(e.target.files?.[0])} aria-describedby="file-rules" />
            {/* a new key for every file, so the sheet slides in again */}
            <span key={file ? `${file.name}-${file.lastModified}` : "none"} className={styles.sheet} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className={styles.mouth} aria-hidden="true" />
            <span className={styles.slotText}>
              <b>{file ? file.name : "pick the file"}</b>
              <small id="file-rules">{file ? "not this one? swap it" : "one paper, PDF or photo, up to 12 pages and 10 MB"}</small>
            </span>
          </label>

          <p className={cx(you.problem, styles.problem)} role="status">
            {paused ? "the reader is off for now, so papers for your radar have to wait. old papers for an unlock still work." : problem}
          </p>
          <button type="submit" className={cx(you.primary, styles.send)} aria-disabled={busy || paused}>
            {busy ? "sending…" : contributing ? "send it for review" : "read my paper"}
          </button>
          <p className={styles.fine}>
            An AI ({AI_READER}) reads the file, so send question papers only: no answer sheets, nothing with a name or seat number on it.{" "}
            {contributing ? "We keep it until it's reviewed, and after that only if it's approved." : "The file is deleted as soon as it's read."}{" "}
            <Link to="/privacy" className={you.inText}>what we keep</Link>
          </p>
        </>
      )}
      {accountsOn && !contributing && (
        <p className={styles.fine}>
          Is it for a subject that isn't here? <Link to="/subjects" className={you.inText}>add your own subject</Link>
        </p>
      )}
    </form>
  );
}

const Choices = ({ of }: { of: readonly { code: string; name: string }[] }) =>
  of.map((s) => (
    <option key={s.code} value={s.code}>
      {s.name}
    </option>
  ));

type OptionProps = { value: UploadPurpose; now: UploadPurpose; onPick: (p: UploadPurpose) => void; title: string; note: string };

function Option({ value, now, onPick, title, note }: OptionProps) {
  return (
    <label className={cx(styles.option, value === now && styles.on)}>
      <input type="radio" name="purpose" value={value} checked={value === now} onChange={() => onPick(value)} />
      <b>{title}</b>
      <small>{note}</small>
    </label>
  );
}

const STATUS: Record<UploadView["status"], string> = {
  processing: "being read",
  ready: "on your radar",
  failed: "couldn't be read",
  pending_review: "in review",
  approved: "approved. legend.",
  rejected: "not this one",
};

function Mine({ uploads, onChange }: { uploads: UploadView[]; onChange: () => void }) {
  const [problem, setProblem] = useState("");
  const remove = async (u: UploadView) => {
    if (!window.confirm("Delete this paper and everything we read from it?")) return;
    setProblem("");
    try {
      await removeUpload(u);
      onChange();
    } catch {
      setProblem("that didn't delete. try again.");
    }
  };
  return (
    <section className={styles.papers} aria-labelledby="papers-title">
      <h2 id="papers-title">your papers</h2>
      <ul>
        {uploads.map((u) => {
          const name = `${CATALOG.find((c) => c.code === u.subject)?.shortName ?? u.subject} ${yy(u.year)}`;
          return (
            <li key={u.id}>
              <Link to={`/upload/${u.id}`}>{name}</Link>
              <span>{STATUS[u.status]}</span>
              {u.status !== "approved" && (
                <button type="button" onClick={() => void remove(u)} aria-label={`delete ${name}`}>
                  delete
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className={you.problem} role="status">
        {problem}
      </p>
    </section>
  );
}
