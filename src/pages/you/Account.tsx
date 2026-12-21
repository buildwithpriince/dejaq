// /account: log in with Google, then one short page about what you study
// (docs/PLAN-ACCOUNTS.md). Later visits change those details or log out.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  cleanPhone, COURSE_MAX, COURSES, LOGIN_PROBLEMS, NEXT_PATH, PHONE, SEMESTER_MAX, yearOfStudy,
  type AccountResponse, type College, type LoginProblem, type Profile,
} from "@shared/account";
import { ALIAS, ALIAS_MAX, rollAlias } from "@shared/alias";
import { ArrowRight, DiceIcon } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { Progress } from "../../components/steps/Steps";
import { getAccount, logInWithGoogle, logOut, saveProfile } from "../../lib/account";
import { getMe, saveAlias } from "../../lib/me";
import { HttpError, type Loadable } from "../../lib/subjects";
import { CollegePicker } from "./CollegePicker";
import { PageTop } from "./PageTop";
import you from "./You.module.css";
import styles from "./Account.module.css";

const LOGIN_PROBLEM: Record<LoginProblem, string> = {
  cancelled: "you stopped at Google. nothing changed.",
  expired: "that login took too long or began in another tab. try again.",
  failed: "the login didn't go through. try again in a minute.",
};
const ALIAS_PROBLEM: Record<number, string> = {
  409: "someone already has that alias. add a number or roll again.",
  422: "that alias won't fly. pick another.",
};

export default function Account() {
  const [account, setAccount] = useState<Loadable<AccountResponse>>({ state: "loading" });
  const [params] = useSearchParams();
  const next = NEXT_PATH.test(params.get("next") ?? "") ? params.get("next")! : "/passport";
  const why = LOGIN_PROBLEMS.find((p) => p === params.get("login"));
  const load = useCallback(() => {
    setAccount({ state: "loading" });
    getAccount().then(
      (data) => setAccount({ state: "ready", data }),
      (err: unknown) => setAccount({ state: "error", status: err instanceof HttpError ? err.status : 0 }),
    );
  }, []);
  useEffect(load, [load]);

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={params.has("next") ? { to: "/", label: "home" } : { to: "/passport", label: "passport" }} />
      {account.state === "loading" ? (
        <p className={you.lead} role="status">
          one second…
        </p>
      ) : account.state === "error" ? (
        <section className={styles.login}>
          <h1 className={cx(you.title, styles.title)}>accounts are on a break.</h1>
          <p className={you.lead}>
            {account.status === 503 ? "We can't reach the login right now. Your radar, practice, focus and squad work without it." : "It didn't load. Check your connection."}
          </p>
          <button type="button" className={you.primary} onClick={load}>
            try again
          </button>
        </section>
      ) : !account.data.signedIn ? (
        <Login next={next} forPapers={/^\/(subjects|s\/)/.test(next)} problem={why ? LOGIN_PROBLEM[why] : ""} />
      ) : (
        <Details profile={account.data.profile} askSemester={account.data.askSemester} next={next} />
      )}
    </main>
  );
}

function Login({ next, forPapers, problem: first = "" }: { next: string; forPapers: boolean; problem?: string }) {
  const [problem, setProblem] = useState(first);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      await logInWithGoogle(next);
    } catch {
      setProblem("that didn't work. check your connection and try again.");
      setBusy(false);
    }
  };
  return (
    <section className={styles.login}>
      {forPapers && <Progress at={1} />}
      <h1 className={cx(you.title, styles.title)}>{forPapers ? "log in to add your papers." : "one login, all your devices."}</h1>
      <p className={you.lead}>
        {forPapers
          ? "Your subjects and papers stay on your account, so they are on every device you use. Only students in your course and semester see what you share, never who added it."
          : "Your aura, stamps, squad and practice come with you. What you did in this browser moves into your account."}
      </p>
      <p role="status" className={you.problem}>
        {problem}
      </p>
      <button type="button" className={cx(you.primary, styles.google)} aria-disabled={busy} onClick={() => void go()}>
        <GoogleMark />
        continue with Google
      </button>
      <p className={styles.small}>
        Google tells us your name, email and picture. Other students never see them, only your alias.{" "}
        <Link to="/privacy" className={you.inText}>
          what we keep
        </Link>
      </p>
    </section>
  );
}

const TYPE_IT = "not listed";
const courseOf = (name: string) => COURSES.find((c) => c.name === name);

function Details({ profile, askSemester, next }: { profile: Profile | null; askSemester: boolean; next: string }) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState({ alias: "", real: false });
  const [alias, setAlias] = useState("");
  const [college, setCollege] = useState<College | null>(profile?.college ?? null);
  const [own, setOwn] = useState(profile !== null && profile.college.kind === "college" && profile.examBody.id === profile.college.id);
  // A university other than the one on the list for this college.
  const [other, setOther] = useState<College | null>(
    profile && ![profile.college.id, profile.college.university?.id].includes(profile.examBody.id)
      ? { ...profile.examBody, kind: "university", city: "", state: "", university: null }
      : null,
  );
  const [course, setCourse] = useState(profile ? (courseOf(profile.course) ? profile.course : TYPE_IT) : "");
  const [typedCourse, setTypedCourse] = useState(profile && !courseOf(profile.course) ? profile.course : "");
  const listed = courseOf(course);
  const [branch, setBranch] = useState(profile ? (listed?.branches.includes(profile.branch) ? profile.branch : TYPE_IT) : "");
  const [typedBranch, setTypedBranch] = useState(profile && !listed?.branches.includes(profile.branch) ? profile.branch : "");
  const [semester, setSemester] = useState(profile ? String(profile.semester) : "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getMe().then(
      (me) => {
        setSaved({ alias: me.alias ?? "", real: me.usesRealName });
        setAlias((now) => now || me.alias || rollAlias());
      },
      () => setAlias((now) => now || rollAlias()),
    );
  }, []);

  const university = college?.kind === "college" ? (other ?? college.university) : null;
  const examBody = college && (college.kind === "university" || own ? college : university);
  const branches = listed?.branches ?? [];
  const branchListed = branches.length > 0 && branch !== TYPE_IT;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const number = cleanPhone(phone);
    const study = {
      course: (listed ? course : typedCourse).trim(),
      branch: (branchListed ? branch : typedBranch).trim(),
    };
    const missing = !ALIAS.test(alias)
      ? "your alias needs 3 to 20 characters: letters, numbers and _."
      : !college
        ? "pick your college, or add it."
        : !examBody
          ? "pick the university that sets your exam paper."
          : study.course.length < 2
            ? "pick your course."
            : branches.length > 0 && !study.branch
              ? "pick your branch."
              : !semester
                ? "pick your semester."
                : number && !PHONE.test(number)
                  ? "that phone number doesn't look right. you can also leave it empty."
                  : "";
    setProblem(missing);
    if (missing || !college || !examBody) return;
    setBusy(true);
    try {
      if (alias !== saved.alias) await saveAlias({ alias, usesRealName: false });
      setSaved((s) => (s.alias === alias ? s : { alias, real: false }));
      await saveProfile({ collegeId: college.id, examBodyId: examBody.id, ...study, semester: Number(semester), phone: number || null });
      navigate(next);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 0;
      setProblem(
        ALIAS_PROBLEM[status] ??
          (status === 429 ? "that's a lot of changes. try again in an hour." : status === 400 ? "something in there isn't right. check your course and branch." : "that didn't save. check your connection and try again."),
      );
      setBusy(false);
    }
  };

  return (
    <>
      {!profile && /^\/(subjects|s\/)/.test(next) && <Progress at={1} />}
      <h1 className={cx(you.title, styles.title)}>{profile ? "your course." : "you're in. what do you study?"}</h1>
      <p className={you.lead}>
        {askSemester
          ? `New term! You said semester ${profile?.semester} last time. Which one is it now?`
          : "This finds the students who sit the same paper as you."}
      </p>
      <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
        <div className={styles.field}>
          <label htmlFor="alias" className={styles.label}>
            alias
          </label>
          <div className={styles.row}>
            <input
              id="alias"
              value={alias}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="alias-hint"
              onChange={(e) => setAlias(e.target.value.replace(/[\s-]+/g, "_").replace(/[^A-Za-z0-9_]/g, "").slice(0, ALIAS_MAX))}
            />
            <button type="button" className={styles.dice} aria-label="Roll another alias" onClick={() => setAlias(rollAlias())}>
              <DiceIcon size={22} />
            </button>
          </div>
          <p id="alias-hint" className={styles.hint}>
            the only name others see. not your Google name.
          </p>
        </div>

        <CollegePicker
          label="university or college"
          hint="like msu baroda, or gtu."
          value={college}
          onPick={(c) => {
            setCollege(c);
            setOther(null);
            setOwn(false);
          }}
        />

        {college?.kind === "college" && (
          <fieldset className={styles.field}>
            <legend className={styles.label}>who sets your exam paper?</legend>
            <label className={styles.choice}>
              <input type="radio" name="sets" checked={!own} onChange={() => setOwn(false)} />
              <span>{university ? university.name : "a university"}</span>
            </label>
            <label className={styles.choice}>
              <input type="radio" name="sets" checked={own} onChange={() => setOwn(true)} />
              <span>my college itself (it's autonomous)</span>
            </label>
            {!own && (other || !college.university) && (
              <CollegePicker universities label="which university?" hint="its name is on top of the paper." value={other} onPick={setOther} />
            )}
          </fieldset>
        )}

        <div className={styles.field}>
          <label htmlFor="course" className={styles.label}>
            course
          </label>
          <select
            id="course"
            value={course}
            onChange={(e) => {
              setCourse(e.target.value);
              setBranch("");
              setTypedBranch("");
            }}
          >
            <option value="" disabled>
              pick one
            </option>
            {COURSES.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
            <option>{TYPE_IT}</option>
          </select>
          {course === TYPE_IT && (
            <input aria-label="Your course" placeholder="your course" maxLength={COURSE_MAX} value={typedCourse} onChange={(e) => setTypedCourse(e.target.value)} />
          )}
        </div>

        {course && (
          <div className={styles.field}>
            <label htmlFor="branch" className={styles.label}>
              {branches.length ? "branch or main subject" : "branch, if your course has one"}
            </label>
            {branches.length > 0 && (
              <select id="branch" value={branch} onChange={(e) => setBranch(e.target.value)}>
                <option value="" disabled>
                  pick one
                </option>
                {branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
                <option>{TYPE_IT}</option>
              </select>
            )}
            {(branches.length === 0 || branch === TYPE_IT) && (
              <input
                {...(branches.length ? { "aria-label": "Your branch", placeholder: "your branch" } : { id: "branch" })}
                maxLength={COURSE_MAX}
                value={typedBranch}
                onChange={(e) => setTypedBranch(e.target.value)}
              />
            )}
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="semester" className={styles.label}>
            semester
          </label>
          <select id="semester" value={semester} onChange={(e) => setSemester(e.target.value)} data-ask={askSemester || undefined}>
            <option value="" disabled>
              pick one
            </option>
            {Array.from({ length: Math.max(listed?.semesters ?? SEMESTER_MAX, Number(semester)) }, (_, i) => i + 1).map((s) => (
              <option key={s} value={s}>
                {s} · year {yearOfStudy(s)}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="phone" className={styles.label}>
            phone number, only if you want
          </label>
          <input id="phone" type="tel" autoComplete="tel" maxLength={24} value={phone} aria-describedby="phone-hint" onChange={(e) => setPhone(e.target.value)} />
          <p id="phone-hint" className={styles.hint}>
            so we can reach you about your account. no ads, and other students never see it.
          </p>
        </div>

        <div className={styles.send}>
          <p role="status" className={you.problem}>
            {problem}
          </p>
          <button type="submit" className={you.primary} aria-disabled={busy}>
            {profile ? "save" : "that's me"}
            <ArrowRight />
          </button>
        </div>
      </form>
      <Leave />
    </>
  );
}

function Leave() {
  const [said, setSaid] = useState("");
  const leave = async () => {
    setSaid("logging out…");
    try {
      await logOut();
      window.location.assign("/"); // a fresh start: nothing of this account stays in memory
    } catch {
      setSaid("that didn't work. check your connection.");
    }
  };
  return (
    <p className={styles.leave}>
      <button type="button" className={you.quiet} onClick={() => void leave()}>
        log out
      </button>
      <Link to="/privacy" className={you.textLink}>
        delete my account
      </Link>
      <span role="status">{said}</span>
    </p>
  );
}

/** Google's own mark, in its own colours, as their rules for this button ask. */
const GoogleMark = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
