import { useEffect, useRef } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router";
import { MineButton } from "../../components/MineButton";
import { TopLinks } from "../../components/nav/Nav";
import { ChevronRight } from "../../components/Icons";
import { ThemeToggle } from "../../components/ThemeToggle";
import { cx } from "../../components/stamp/style";
import { Back, Steps } from "../../components/steps/Steps";
import { Campus } from "../../components/stamp/PassportStamp";
import { clock, useFocus } from "../../lib/focus";
import { useOwn } from "../../lib/own";
import { ensureSession } from "../../lib/session";
import { useSubjectPage, useSubjects } from "../../lib/subjects";
import { PC, useMedia } from "../../lib/useMedia";
import NotFound from "../NotFound";
import { NotNow } from "../own/Subjects";
import { InviteStrip } from "../you/InviteStrip";
import type { SubjectContext } from "./context";
import styles from "./Subject.module.css";
import { useSubjectBase, useSubjectCode } from "../../lib/subjectCode";

type Tab = { to: string; label: string; short?: string; end: boolean; title: string; hint: string };
const TABS: Tab[] = [
  { to: "", label: "radar", end: true, title: "what keeps coming back", hint: "Every row is a topic, every column a paper. The numbers are its marks." },
  { to: "repeats", label: "repeat offenders", short: "repeats", end: false, title: "seen these q’s before", hint: "Questions that came back in two or more papers, and when." },
  { to: "mock", label: "mock paper", short: "mock", end: false, title: "your practice paper", hint: "A practice paper built from the pattern. Time yourself, then check how you did." },
  { to: "practice", label: "practice", end: false, title: "lock in", hint: "One question at a time. Rate how it went and it comes back when you need it." },
];
/** Only a subject a student added has papers you can look at and add to. */
const PAPERS: Tab = { to: "papers", label: "papers", end: false, title: "what it's built on", hint: "The papers this radar is made from." };

export default function SubjectLayout() {
  const code = useSubjectCode();
  const base = useSubjectBase();
  const { entry, view, isOwn } = useSubjectPage(code);
  const own = useOwn(isOwn ? code : undefined);
  const tabs = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const pc = useMedia(PC);
  const { run } = useFocus();
  const subjects = useSubjects();

  // Practice asks for the device session first: have it ready by the time someone taps there.
  useEffect(() => void ensureSession().catch(() => undefined), []);

  // The tab row can scroll sideways on a very narrow phone: bring the open tab into view.
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [pathname, view.state]);

  // The browser tab names the subject and the tab.
  const here = (isOwn ? [...TABS, PAPERS] : TABS).find((t) => t.to && pathname.includes(`/${t.to}`)) ?? TABS[0]!;
  const title = entry?.name;
  useEffect(() => {
    if (title) document.title = `${title} · ${here.label} · déjà q`;
  }, [title, here.label]);

  const onPapers = pathname.endsWith("/papers");
  if (!entry || (onPapers && !isOwn)) return <NotFound />;
  // Nothing to count yet: its papers page is the only page it has.
  const empty = isOwn && own.state === "ready" && view.state === "error";
  if (empty && !onPapers) return <Navigate to={`${base}/papers`} replace />;

  const listed = !isOwn && subjects.state === "ready" ? subjects.data.find((s) => s.code === entry.code) : undefined;

  // On a PC every tab has its own headline; phones keep the subject's name.
  const tabList = isOwn ? [...TABS, PAPERS] : TABS;
  const tab = tabList.find((t) => t.to && pathname.includes(`/${t.to}`)) ?? TABS[0]!;

  // The tabs are in the order you'd use them, so each one leads to the next.
  const mineButton = listed && <MineButton code={entry.code} name={entry.name} mine={listed.mine === true} className={styles.mine} />;

  // Wrapped, the receipt and the timer: in the row of the tabs on a PC, after the radar on a phone.
  const focusNow = run?.kind === "focus" ? clock(run.shownMs) : run ? "on break" : "focus";
  const extras = [
    { to: `${base}/wrapped`, label: "play wrapped", what: "this pattern as a story, five slides" },
    { to: `${base}/receipt`, label: "print receipt", what: "one page of it to keep or share" },
    { to: "/focus", label: focusNow, what: run ? "your timer is running" : "a study timer that earns aura", state: { subject: entry.code } },
  ];
  // On a phone it's one more card; on a PC it sits next to the subject's name, where the row has room.
  const countdown = { to: `${base}/plan`, label: "exam countdown", what: "pick your exam date, get a plan for every day" };

  const at = tabList.indexOf(tab);
  const step = (i: number) => {
    const t = tabList[i];
    return t && { to: t.to ? `${base}/${t.to}` : base, label: t.label };
  };

  return (
    <Campus.Provider value={isOwn ? "PYQ" : "MSU"}>
      {!isOwn && <InviteStrip code={entry.code} />}
      <main className={styles.page}>
        <div className={styles.topBar}>
          {pc && (
            <Link to="/" aria-label="déjà q, back to home" className={styles.home}>
              <span className={styles.brand}>
                déjà <span>q</span>
              </span>
            </Link>
          )}
          <TopLinks className={styles.places} />
          <div className={styles.crumbs}>
            <Back to="/subjects" label="all subjects" />
            {pc && !empty && <span className={styles.badge}>{entry.name}</span>}
            {pc && view.state === "ready" && !empty && (
              <Link to={countdown.to} className={styles.countdown}>
                {countdown.label}
              </Link>
            )}
            {!pc && mineButton}
          </div>
          <ThemeToggle className={styles.paperSwitch} />
        </div>

        <h1 className={cx(styles.title, empty && styles.wraps, !pc && entry.name.length > 24 && styles.long)}>
          {pc && !empty ? tab.title : entry.name}
          <span className={styles.dot}>.</span>
        </h1>

        {view.state === "loading" && <p className={styles.status}>reading the papers…</p>}
        {isOwn && own.state === "error" && <NotNow status={own.status} next={base} />}
        {empty && <Outlet />}
        {!isOwn && view.state === "error" && (
          <p className={styles.status}>
            {view.status === 403 ? (
              <>
                this subject is classified. <Link to="/unlock">declassify it</Link>
              </>
            ) : view.status === 404 ? (
              "papers for this subject are landing soon."
            ) : (
              <>
                the lore didn't load. check your connection.{" "}
                {view.retry && (
                  <button type="button" className={styles.retry} onClick={view.retry}>
                    try again
                  </button>
                )}
              </>
            )}
          </p>
        )}

        {view.state === "ready" && (
          <>
            {pc && (
              <div className={styles.extras}>
                {extras.map((x) => (
                  <Link key={x.to} to={x.to} state={x.state}>
                    {x.label}
                  </Link>
                ))}
                {mineButton}
              </div>
            )}

            <nav ref={tabs} aria-label={`${entry.shortName} sections`} className={styles.tabs}>
              {tabList.map((t) => (
                <NavLink
                  key={t.label}
                  to={t.to ? `${base}/${t.to}` : base}
                  end={t.end}
                  className={({ isActive }) => (isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab)}
                >
                  {pc ? t.label : (t.short ?? t.label)}
                </NavLink>
              ))}
            </nav>

            {!pc && <p className={styles.tabHint}>{tab.hint}</p>}

            <Outlet context={{ ...view.data, entry } satisfies SubjectContext} />
            {!pc && tab === TABS[0] && (
              <section aria-labelledby="extras" className={styles.extraCards}>
                <h2 id="extras">more from this subject</h2>
                {[...extras, countdown].map((x) => (
                  <Link key={x.to} to={x.to} state={"state" in x ? x.state : undefined}>
                    <span>
                      <b>{x.label}</b>
                      <small>{x.what}</small>
                    </span>
                    <ChevronRight size={22} />
                  </Link>
                ))}
              </section>
            )}
            <Steps label="Before and after this page" back={step(at - 1)} next={step(at + 1)} />
          </>
        )}
      </main>
    </Campus.Provider>
  );
}
