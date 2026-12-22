// /s/:code/add: pick a PDF or photos, look at every page, cover what others shouldn't see, send.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { AI_READER } from "@shared/brand";
import { OWN_CODE, SESSION_NAMES, type Session } from "@shared/own";
import { SESSIONS } from "@shared/subject";
import { istDay } from "@shared/time";
import { UPLOAD_FIRST_YEAR, UPLOAD_MAX_BYTES, UPLOAD_MAX_PAGES, UPLOAD_MIMES } from "@shared/upload";
import { cx } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { sendPaper, useOwn } from "../../lib/own";
import { dropPage, finished, makePages, type Box, type Page } from "../../lib/pages";
import { waitFor } from "../../lib/reading";
import { UploadError } from "../../lib/uploads";
import NotFound from "../NotFound";
import field from "../you/Account.module.css";
import { Progress } from "../../components/steps/Steps";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import { CoverPage, Covers } from "./CoverPage";
import { NotNow } from "./Subjects";
import styles from "./Own.module.css";
import { useSubjectBase, useSubjectCode } from "../../lib/subjectCode";

const THIS_YEAR = Number(istDay().slice(0, 4));
const YEARS = Array.from({ length: THIS_YEAR - UPLOAD_FIRST_YEAR + 1 }, (_, i) => THIS_YEAR - i);

export default function AddPaper() {
  const code = useSubjectCode() ?? "";
  const base = useSubjectBase();
  const own = useOwn(OWN_CODE.test(code) ? code : undefined);
  if (!OWN_CODE.test(code)) return <NotFound />;
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={{ to: `${base}/papers`, label: "papers" }} />
      {own.state === "ready" && own.data.subject.papers.length === 0 && <Progress at={3} />}
      <h1 className={you.title}>
        add a paper<span>.</span>
      </h1>
      {own.state === "loading" && <p role="status">loading…</p>}
      {own.state === "error" && <NotNow status={own.status} next={`${base}/add`} />}
      {own.state === "ready" && <Form code={code} name={own.data.subject.name} canRead={own.data.canRead} />}
    </main>
  );
}

function Form({ code, name, canRead }: { code: string; name: string; canRead: boolean }) {
  const base = useSubjectBase();
  const [pages, setPages] = useState<Page[]>([]);
  const [year, setYear] = useState("");
  const [session, setSession] = useState<Session | "">("");
  const [secret, setSecret] = useState(false);
  const [state, setState] = useState<"idle" | "opening" | "sending">("idle");
  const [problem, setProblem] = useState("");
  const [covering, setCovering] = useState<number | null>(null);
  const navigate = useNavigate();
  const busy = state !== "idle";

  // The pictures live in memory until this page is left.
  const now = useRef(pages);
  now.current = pages;
  useEffect(() => () => now.current.forEach(dropPage), []);

  const take = async (files: File[]) => {
    if (files.length === 0 || busy) return;
    setState("opening");
    setProblem("");
    try {
      const more = await makePages(files, UPLOAD_MAX_PAGES - pages.length);
      setPages((list) => [...list, ...more]);
    } catch (err) {
      setProblem(err instanceof UploadError ? err.message : "that file didn't open. try taking photos of it.");
    }
    setState("idle");
  };
  const leaveOut = (page: Page) => {
    dropPage(page);
    setPages((list) => list.filter((p) => p.id !== page.id));
  };
  const cover = (id: number, covered: Box[]) => setPages((list) => list.map((p) => (p.id === id ? { ...p, covered } : p)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !canRead) return;
    if (pages.length === 0) return setProblem("pick the paper first.");
    if (!year) return setProblem("which year is it from?");
    if (!session) return setProblem("which exam is it?");
    setState("sending");
    setProblem("");
    try {
      const pictures: Blob[] = [];
      for (const p of pages) pictures.push(await finished(p)); // one at a time: phones have little memory
      if (pictures.reduce((sum, p) => sum + p.size, 0) > UPLOAD_MAX_BYTES * 0.98) throw new UploadError("that's too much for one paper. leave out a page that isn't needed.");
      waitFor(code, await sendPaper({ code, pages: pictures, year: Number(year), session, shared: !secret }));
      navigate(`${base}/papers`);
    } catch (err) {
      setProblem(err instanceof UploadError ? err.message : "that didn't send. try again.");
      setState("idle");
    }
  };

  const open = pages.find((p) => p.id === covering);
  return (
    <>
      <p className={you.lead}>{name}. One question paper, every page of it. It opens on your device first, so you see what you send.</p>
      <form className={cx(field.form, styles.form, styles.adding)} onSubmit={(e) => void submit(e)} noValidate>
        <div className={cx(field.field, styles.pagesField)}>
          <label className={cx(styles.slot, pages.length > 0 && styles.slim)}>
            <input
              type="file"
              multiple
              accept={UPLOAD_MIMES.join(",")}
              disabled={busy || pages.length >= UPLOAD_MAX_PAGES}
              aria-describedby="pages-rules"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                void take(files);
              }}
            />
            <b>{state === "opening" ? "opening it…" : pages.length > 0 ? "add more pages" : "pick a PDF or photos"}</b>
            <small id="pages-rules">up to {UPLOAD_MAX_PAGES} pages. a photo per page is fine.</small>
          </label>
          {pages.length > 0 && (
            <ol className={styles.pages} aria-label={plural(pages.length, "page")}>
              {pages.map((p, i) => (
                <li key={p.id}>
                  <button type="button" className={styles.thumb} aria-label={`look at page ${i + 1} or cover a part of it`} onClick={() => setCovering(p.id)}>
                    <img src={p.url} alt="" />
                    <Covers boxes={p.covered} />
                  </button>
                  <span>
                    page {i + 1}
                    {p.covered.length > 0 && ", covered"}
                  </span>
                  <button type="button" className={you.quiet} aria-label={`leave out page ${i + 1}`} disabled={busy} onClick={() => leaveOut(p)}>
                    leave out
                  </button>
                </li>
              ))}
            </ol>
          )}
          {pages.length > 0 && <p className={field.hint}>Is there a name, a seat number, writing or a stamp on it? Tap the page and cover it. A page that looks empty? Take a photo of it instead.</p>}
        </div>

        <div className={styles.fields}>
          <div className={styles.two}>
            <div className={field.field}>
              <label className={field.label} htmlFor="year">
                year
              </label>
              <select id="year" value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="">pick one</option>
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className={field.field}>
              <label className={field.label} htmlFor="session">
                exam
              </label>
              <select id="session" value={session} onChange={(e) => setSession(e.target.value as Session | "")}>
                <option value="">pick one</option>
                {SESSIONS.map((s) => (
                  <option key={s} value={s}>
                    {SESSION_NAMES[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.sharing}>
            <p className={field.label}>{secret ? "only you will see it" : "shared with your course"}</p>
            <p className={field.hint}>
              {secret
                ? "Nobody else sees it, and its pictures are deleted as soon as it's read."
                : "Students in your course who have this subject see the pages and the questions. They never see who added it. You can take it back any time."}
            </p>
            <label className={field.choice}>
              <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
              keep it private
            </label>
          </div>

          <p role="status" className={you.problem}>
            {canRead ? problem : "the reader is off for now, so new papers have to wait."}
          </p>
          <button type="submit" className={you.primary} aria-disabled={busy || !canRead}>
            {state === "sending" ? "sending…" : secret ? "read it, just for me" : "share it and read it"}
          </button>
          <p className={field.hint}>
            An AI ({AI_READER}) reads the pages, so send question papers only: no answer sheets, and nothing you're not allowed to pass on.{" "}
            <Link to="/privacy" className={you.inText}>
              what we keep
            </Link>
          </p>
        </div>
      </form>
      {open && <CoverPage page={open} nr={pages.indexOf(open) + 1} onCover={(boxes) => cover(open.id, boxes)} onClose={() => setCovering(null)} />}
    </>
  );
}
